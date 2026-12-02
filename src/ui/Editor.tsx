import { useCallback, useEffect, useRef, useState } from 'react';
import { playSongNote, silenceAll } from '../audio/playback';
import { synth } from '../audio/synth';
import { isBlack, noteName, PIANO_MAX, PIANO_MIN } from '../core/notes';
import { barBeats, docLengthBeats, docToMidi, emptyDoc, History, newId, noteAt, snap, type EdNote, type EditorDoc } from '../editor/doc';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { loadEditorDoc, saveEditorDoc } from '../state/library';
import { downloadBytes } from '../state/recordings';
import { settings } from '../state/settings';
import type { Hand } from '../songs/types';
import { Seg } from './controls';

const ROW = 14; // px per semitone row
const KEYS_W = 48; // left key column
const RULER_H = 22;
const rows = PIANO_MAX - PIANO_MIN + 1;

type Drag =
  | { kind: 'move'; id: number; offset: number; changed: boolean }
  | { kind: 'resize'; id: number; changed: boolean }
  | null;

export function Editor({ songId, go }: { songId: string; go: (route: string) => void }) {
  const t = useT();
  const s = settings.use();
  const [doc, setDoc] = useState<EditorDoc | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [grid, setGrid] = useState(0.5);
  const [len, setLen] = useState(1);
  const [hand, setHand] = useState<Hand>('R');
  const [ppb, setPpb] = useState(64); // px per beat
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [stepInput, setStepInput] = useState(false);
  const [flash, setFlash] = useState('');
  const history = useRef(new History());
  const drag = useRef<Drag>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  docRef.current = doc;

  // Load.
  useEffect(() => {
    let alive = true;
    if (songId === 'new') {
      setDoc(emptyDoc(t('editorUntitled')));
      setSavedId(null);
    } else {
      void loadEditorDoc(songId).then((r) => {
        if (!alive) return;
        if (!r) { setDoc(emptyDoc(t('editorUntitled'))); return; }
        setDoc(r.doc);
        setSavedId(r.copy ? null : songId);
      });
    }
    return () => { alive = false; };
  }, [songId]);

  // Scroll to the notes (or middle C) once loaded.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!doc || scrolled.current || !scroller.current) return;
    scrolled.current = true;
    const ps = doc.notes.map((n) => n.pitch);
    const centre = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 60;
    scroller.current.scrollTop = (PIANO_MAX - centre) * ROW - scroller.current.clientHeight / 2;
  }, [doc]);

  /** Apply a change; `record` pushes an undo step first. */
  const change = useCallback((fn: (d: EditorDoc) => EditorDoc, record = true) => {
    const cur = docRef.current;
    if (!cur) return;
    if (record) history.current.push(cur);
    const next = fn(structuredClone(cur));
    docRef.current = next;
    setDoc(next);
    setDirty(true);
  }, []);

  const updateNote = (id: number, patch: Partial<EdNote>, record = false) =>
    change((d) => ({ ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }), record);

  const preview = (pitch: number) => {
    synth.unlock();
    synth.play(pitch, 85, 0.35, `ed:${pitch}`);
  };

  // ---- pointer interaction on the roll ----
  const pos = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return { beat: Math.max(0, x / ppb), pitch: PIANO_MAX - Math.floor(y / ROW), x };
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!doc || e.button !== 0) return;
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
    const { beat, pitch, x } = pos(e);
    const hit = noteAt(doc, beat, pitch);
    if (hit) {
      setSel(hit.id);
      preview(hit.pitch);
      const nearEnd = (hit.start + hit.dur) * ppb - x < 7;
      history.current.push(doc);
      drag.current = nearEnd ? { kind: 'resize', id: hit.id, changed: false } : { kind: 'move', id: hit.id, offset: beat - hit.start, changed: false };
      return;
    }
    if (stepInput) { setCursor(snap(Math.floor(beat / grid) * grid, grid)); return; }
    const n: EdNote = { id: newId(), pitch, start: Math.floor(beat / grid) * grid, dur: len, vel: 90, hand };
    change((d) => ({ ...d, notes: [...d.notes, n] }));
    setSel(n.id);
    preview(pitch);
    drag.current = { kind: 'resize', id: n.id, changed: true };
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const dr = drag.current;
    const d = docRef.current;
    if (!dr || !d) return;
    const { beat, pitch } = pos(e);
    const n = d.notes.find((x) => x.id === dr.id);
    if (!n) return;
    if (dr.kind === 'move') {
      const start = Math.max(0, snap(beat - dr.offset, grid));
      const p = Math.max(PIANO_MIN, Math.min(PIANO_MAX, pitch));
      if (start !== n.start || p !== n.pitch) {
        if (p !== n.pitch) preview(p);
        dr.changed = true;
        updateNote(n.id, { start, pitch: p });
      }
    } else {
      const dur = Math.max(grid, snap(beat, grid) - n.start);
      if (dur !== n.dur) { dr.changed = true; updateNote(n.id, { dur }); }
    }
  };

  const onUp = () => {
    const dr = drag.current;
    drag.current = null;
    // A click that changed nothing should not leave an undo step behind.
    if (dr && !dr.changed && docRef.current) history.current.undo(docRef.current);
  };

  const onDouble = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!doc) return;
    const { beat, pitch } = pos(e);
    const hit = noteAt(doc, beat, pitch);
    if (hit) { change((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== hit.id) })); setSel(null); }
  };

  // ---- keyboard shortcuts ----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        const cur = docRef.current;
        if (!cur) return;
        const r = e.shiftKey ? history.current.redo(cur) : history.current.undo(cur);
        if (r) { docRef.current = r; setDoc(r); setDirty(true); }
        return;
      }
      if (mod && e.code === 'KeyS') { e.preventDefault(); void save(); return; }
      if (sel === null) return;
      const n = docRef.current?.notes.find((x) => x.id === sel);
      if (!n) return;
      if (e.code === 'Delete' || (e.code === 'Backspace' && !stepInput)) {
        e.preventDefault();
        change((d) => ({ ...d, notes: d.notes.filter((x) => x.id !== sel) }));
        setSel(null);
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const p = Math.max(PIANO_MIN, Math.min(PIANO_MAX, n.pitch + (e.code === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1)));
        updateNote(n.id, { pitch: p }, true);
        preview(p);
      } else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !e.shiftKey) {
        e.preventDefault();
        updateNote(n.id, { start: Math.max(0, n.start + (e.code === 'ArrowRight' ? grid : -grid)) }, true);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  // ---- step input: play notes (MIDI / computer keyboard) to write them ----
  const stepTimer = useRef(0);
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  useEffect(() => {
    if (!stepInput) return;
    return inputBus.subscribe((e) => {
      if (e.type !== 'noteon' || e.source === 'pointer') return;
      const at = cursorRef.current;
      const n: EdNote = { id: newId(), pitch: e.pitch, start: at, dur: len, vel: e.velocity, hand: e.pitch < 60 ? 'L' : 'R' };
      change((d) => ({ ...d, notes: [...d.notes, n] }));
      // Notes played together form a chord; then the cursor moves on.
      clearTimeout(stepTimer.current);
      stepTimer.current = window.setTimeout(() => setCursor(at + len), 140);
    });
  }, [stepInput, len, change]);

  // ---- playback ----
  const timers = useRef<number[]>([]);
  const raf = useRef(0);
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    cancelAnimationFrame(raf.current);
    silenceAll();
    setPlayhead(null);
  };
  useEffect(() => stop, []);
  const play = () => {
    if (!doc) return;
    if (playhead !== null) { stop(); return; }
    synth.unlock();
    const spb = 60 / doc.bpm;
    const from = stepInput ? cursor : 0;
    const end = Math.max(from, ...doc.notes.map((n) => n.start + n.dur));
    for (const n of doc.notes) {
      if (n.start < from) continue;
      timers.current.push(window.setTimeout(() => playSongNote({ pitch: n.pitch, time: 0, duration: n.dur * spb, velocity: n.vel, hand: n.hand, track: 0 }, 1), (n.start - from) * spb * 1000));
    }
    const t0 = performance.now();
    const tick = () => {
      const b = from + (performance.now() - t0) / 1000 / spb;
      if (b > end + 0.5) { stop(); return; }
      setPlayhead(b);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  // ---- save / export ----
  const save = async (): Promise<string | null> => {
    const d = docRef.current;
    if (!d) return null;
    const id = savedId ?? `edit-${Date.now().toString(36)}`;
    await saveEditorDoc(id, d);
    setSavedId(id);
    setDirty(false);
    setFlash(t('editorSaved'));
    setTimeout(() => setFlash(''), 1500);
    if (songId !== id) window.history.replaceState(null, '', `#/editor/${encodeURIComponent(id)}`);
    return id;
  };

  const leave = (route: string) => {
    if (dirty && !confirm(t('editorUnsaved'))) return;
    stop();
    go(route);
  };

  if (!doc) return <div className="container muted">{t('loading')}</div>;

  const beats = docLengthBeats(doc);
  const width = beats * ppb;
  const height = rows * ROW;
  const bar = barBeats(doc.timeSig);
  const selNote = doc.notes.find((n) => n.id === sel);
  const lens: [number, string][] = [[4, '𝅝'], [2, '𝅗𝅥'], [1, '♩'], [0.5, '♪'], [0.25, '𝅘𝅥𝅯']];

  return (
    <div className="player">
      <div className="toolbar">
        <button className="btn ghost icon" onClick={() => leave('library')} aria-label={t('back')}>←</button>
        <input className="title-input" value={doc.title} aria-label={t('editorTitle')}
          onChange={(e) => change((d) => ({ ...d, title: e.target.value }), false)} />
        <button className="btn primary play-btn" onClick={play}>{playhead !== null ? `■ ${t('stop')}` : `▶ ${t('play')}`}</button>
        <label className="speed small">BPM
          <input type="number" min={30} max={240} value={doc.bpm} style={{ width: 64 }}
            onChange={(e) => change((d) => ({ ...d, bpm: Math.max(30, Math.min(240, Number(e.target.value) || 90)) }), false)} />
        </label>
        <select value={doc.timeSig.join('/')} aria-label={t('editorTimeSig')}
          onChange={(e) => change((d) => ({ ...d, timeSig: e.target.value.split('/').map(Number) as [number, number] }))}>
          {['2/4', '3/4', '4/4', '6/8', '3/8'].map((v) => <option key={v}>{v}</option>)}
        </select>
        <div className="sep hide-sm" />
        <span className="muted small hide-sm">{t('editorLength')}</span>
        <Seg value={len} onChange={setLen} options={lens.map(([v, g]) => [v, <span key={v} className="glyph">{g}</span>])} />
        <span className="muted small hide-sm">{t('editorGrid')}</span>
        <Seg value={grid} onChange={setGrid} options={[[1, '1/4'], [0.5, '1/8'], [0.25, '1/16']]} />
        <Seg value={hand} onChange={setHand}
          options={[['L', <span key="l" style={{ color: 'var(--left)' }}>{s.lang === 'it' ? 'Sx' : 'L'}</span>], ['R', <span key="r" style={{ color: 'var(--accent)' }}>{s.lang === 'it' ? 'Dx' : 'R'}</span>]]} />
        {selNote && (
          <button className="btn" onClick={() => updateNote(selNote.id, { hand: selNote.hand === 'L' ? 'R' : 'L' }, true)}>
            ⇄ {t('editorSwapHand')}
          </button>
        )}
        <button className="btn icon" onClick={() => setPpb((z) => Math.max(16, z / 1.4))} aria-label="zoom out">−</button>
        <button className="btn icon" onClick={() => setPpb((z) => Math.min(240, z * 1.4))} aria-label="zoom in">+</button>
        <button className={`btn ${stepInput ? 'rec-on' : ''}`} onClick={() => setStepInput((v) => !v)} title={t('editorStepHelp')}>
          {stepInput ? '● ' : ''}{t('editorStep')}
        </button>
        <div className="spacer" />
        {flash && <span className="chip on"><span className="dot" />{flash}</span>}
        <button className="btn" onClick={() => downloadBytes(docToMidi(doc), `${doc.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'song'}.mid`)}>⬇ MIDI</button>
        <button className="btn" onClick={() => void save()}>{t('save')}{dirty ? ' •' : ''}</button>
        <button className="btn primary" onClick={async () => { const id = await save(); if (id) leave(`play/${encodeURIComponent(id)}`); }}>{t('editorPractice')}</button>
      </div>

      <div className="roll" ref={scroller}>
        <div className="roll-ruler" style={{ width: width + KEYS_W }}>
          <div className="roll-corner" />
          <svg width={width} height={RULER_H} className="ruler-svg"
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setCursor(snap((e.clientX - r.left) / ppb, grid)); }}>
            {Array.from({ length: Math.ceil(beats / bar) }, (_, i) => (
              <g key={i}>
                <line x1={i * bar * ppb} x2={i * bar * ppb} y1={0} y2={RULER_H} stroke="var(--border)" />
                <text x={i * bar * ppb + 4} y={15} fontSize={11} fill="var(--muted)">{i + 1}</text>
              </g>
            ))}
          </svg>
        </div>
        <div className="roll-body" style={{ width: width + KEYS_W }}>
          <svg width={KEYS_W} height={height} className="roll-keys">
            {Array.from({ length: rows }, (_, i) => {
              const p = PIANO_MAX - i;
              return (
                <g key={p} onPointerDown={() => preview(p)}>
                  <rect x={0} y={i * ROW} width={KEYS_W} height={ROW} fill={isBlack(p) ? 'var(--key-black)' : 'var(--key-white)'} stroke="var(--border)" strokeWidth={0.5} />
                  {p % 12 === 0 && <text x={KEYS_W - 4} y={i * ROW + ROW - 3} fontSize={10} textAnchor="end" fill="#666">{noteName(p, s.naming)}</text>}
                </g>
              );
            })}
          </svg>
          <svg width={width} height={height} className="roll-grid"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}>
            {Array.from({ length: rows }, (_, i) => {
              const p = PIANO_MAX - i;
              return <rect key={p} x={0} y={i * ROW} width={width} height={ROW} fill={isBlack(p) ? 'var(--surface-2)' : 'var(--surface)'} />;
            })}
            {Array.from({ length: Math.ceil(beats / grid) }, (_, i) => {
              const b = i * grid;
              const strong = Math.abs(b / bar - Math.round(b / bar)) < 1e-6;
              const beat = Math.abs(b - Math.round(b)) < 1e-6;
              return <line key={i} x1={b * ppb} x2={b * ppb} y1={0} y2={height} stroke={strong ? 'var(--muted)' : 'var(--border)'} strokeOpacity={strong ? 0.6 : beat ? 0.9 : 0.4} />;
            })}
            {[...Array(8)].map((_, o) => <line key={o} x1={0} x2={width} y1={(PIANO_MAX - (24 + o * 12)) * ROW + ROW} y2={(PIANO_MAX - (24 + o * 12)) * ROW + ROW} stroke="var(--border)" />)}
            {doc.notes.map((n) => (
              <rect key={n.id} x={n.start * ppb + 0.5} y={(PIANO_MAX - n.pitch) * ROW + 1} width={Math.max(4, n.dur * ppb - 1)} height={ROW - 2} rx={3}
                fill={n.hand === 'L' ? 'var(--left)' : 'var(--accent)'} fillOpacity={0.35 + 0.65 * (n.vel / 127)}
                stroke={n.id === sel ? 'var(--text)' : 'none'} strokeWidth={1.5} style={{ cursor: 'grab' }} />
            ))}
            {stepInput && <line x1={cursor * ppb} x2={cursor * ppb} y1={0} y2={height} stroke="var(--bad)" strokeWidth={2} />}
            {playhead !== null && <line x1={playhead * ppb} x2={playhead * ppb} y1={0} y2={height} stroke="var(--ok)" strokeWidth={2} />}
          </svg>
        </div>
      </div>
      <div className="roll-help muted small">{stepInput ? t('editorStepHelp') : t('editorHelp')}</div>
    </div>
  );
}
