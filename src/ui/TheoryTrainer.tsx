import { useEffect, useMemo, useRef, useState } from 'react';
import { PathNextButton } from './pathFlow';
import { synth } from '../audio/synth';
import { detectChord, chordLabel, intervalName } from '../core/chords';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { setKeyboardResolver } from '../input/computerKeyboard';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import {
  CHORDS, INTERVALS, cardId, makeChord, makeInterval, playsChord, questionPitches, type ChordQ, type IntervalQ, type Question,
} from '../theory/questions';
import { grade, LETTERS, noteToPitch, writtenLabel, type Accidental, type CardStat, type Letter } from '../theory/reading';
import { Row, Seg, Switch } from './controls';
import { Stage } from './Stage';
import { Staff } from './Staff';
import { emitDone } from '../path/events';

export type Kind = 'intervals' | 'chords';
export type Mode = 'recognize' | 'play' | 'ear';

export const theoryStore = createStore('pt.theory', {
  intervals: { mode: 'recognize' as Mode, all: false, accidentals: false },
  chords: { mode: 'recognize' as Mode, all: false, inversions: false, accidentals: false },
  stats: {} as Record<string, CardStat>,
});

const SESSION = 15;
const WEIGHT = [0, 8, 4, 2, 1, 0.5];

interface Card { id: string; make: (rnd: () => number) => Question }

export function TheoryTrainer({ kind, forceMode, back }: { kind: Kind; forceMode?: Mode; back: () => void }) {
  const t = useT();
  const s = settings.use();
  const st = theoryStore.use();
  const prefs = st[kind];
  const mode: Mode = forceMode ?? prefs.mode;
  const setPrefs = (p: Partial<typeof prefs>) => theoryStore.set({ [kind]: { ...prefs, ...p } } as never);

  // Deck of what can be asked with the current options.
  const deck: Card[] = useMemo(() => {
    if (kind === 'intervals') {
      return INTERVALS.filter((d) => prefs.all || d.basic).map((d) => ({ id: `int:${d.id}`, make: (r) => makeInterval(d, r, prefs.accidentals) }));
    }
    const c = prefs as typeof st.chords;
    const invs = c.inversions && mode !== 'ear' ? [0, 1, 2] : [0];
    return CHORDS.filter((d) => c.all || d.basic).flatMap((d) => invs.map((inv) => ({ id: `chord:${d.id}:${inv}`, make: (r: () => number) => makeChord(d, inv, r, c.accidentals) })));
  }, [kind, prefs, mode]);

  const [running, setRunning] = useState(false);
  const [q, setQ] = useState<Question | null>(null);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);
  const [results, setResults] = useState<{ id: string; ok: boolean }[]>([]);
  const [root, setRoot] = useState<{ letter: Letter | null; acc: Accidental }>({ letter: null, acc: '' });
  const [inv, setInv] = useState(0);
  const qRef = useRef<Question | null>(null);
  qRef.current = q;
  const answered = useRef(false);
  const resultsRef = useRef<{ id: string; ok: boolean }[]>([]);
  const lastId = useRef<string | null>(null);

  const pick = (): Card => {
    const stats = theoryStore.get().stats;
    const w = deck.map((c) => (c.id === lastId.current && deck.length > 1 ? 0 : stats[c.id] ? WEIGHT[Math.max(1, Math.min(5, Math.floor(stats[c.id].box)))] : 5));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < deck.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return deck[i]; }
    return deck[0];
  };

  const listen = (qq: Question | null = qRef.current) => {
    if (!qq) return;
    synth.unlock();
    const ps = questionPitches(qq);
    ps.forEach((p, i) => window.setTimeout(() => synth.play(p, 85, 0.5, `th:${p}:a`), i * 450));
    window.setTimeout(() => ps.forEach((p) => synth.play(p, 80, 1.2, `th:${p}:b`)), ps.length * 450 + 150);
  };

  const next = () => {
    const c = pick();
    lastId.current = c.id;
    const nq = c.make(Math.random);
    setQ(nq);
    setAnswer(null);
    setRoot({ letter: null, acc: '' });
    setInv(0);
    answered.current = false;
    if (mode === 'ear') window.setTimeout(() => listen(nq), 250);
  };

  const start = () => {
    synth.unlock();
    setResults([]);
    resultsRef.current = [];
    setRunning(true);
    next();
  };

  const finish = (ok: boolean, text: string) => {
    if (answered.current || !qRef.current) return;
    answered.current = true;
    const id = cardId(qRef.current);
    theoryStore.set({ stats: { ...theoryStore.get().stats, [id]: grade(theoryStore.get().stats[id], ok, 1000) } });
    setAnswer({ ok, text });
    const res = [...resultsRef.current, { id, ok }];
    resultsRef.current = res;
    setResults(res);
    window.setTimeout(() => {
      if (res.length >= SESSION) {
        setRunning(false);
        setQ(null);
        const pr = theoryStore.get()[kind] as { all: boolean; inversions?: boolean };
        emitDone({ kind: 'theory', what: kind, mode, all: pr.all, inversions: !!pr.inversions, accuracy: res.filter((r) => r.ok).length / res.length });
      } else next();
    }, ok ? 800 : 2200);
  };

  // ---- names ----
  const intName = (id: string) => intervalName(INTERVALS.find((d) => d.id === id)!.semis, s.lang);
  const quality = (id: string) => t(`q_${id}` as 'q_maj');
  const invName = (i: number) => [t('invRoot'), t('inv1'), t('inv2')][i];
  const chordName = (c: ChordQ) => `${writtenLabel(c.root, s.naming, false)} ${quality(c.def.id)}${c.inversion ? ` · ${invName(c.inversion)}` : ''}`;
  const correctText = (qq: Question) => (qq.kind === 'interval' ? intName(qq.def.id) : mode === 'ear' ? quality(qq.def.id) : chordName(qq));
  const cardName = (id: string) => {
    const [k, a, b] = id.split(':');
    return k === 'int' ? intName(a) : `${quality(a)}${Number(b) ? ` · ${invName(Number(b))}` : ''}`;
  };

  // ---- play mode: listen to the keyboard ----
  useEffect(() => {
    if (!running || mode !== 'play') return;
    const off = inputBus.subscribe((e) => {
      const qq = qRef.current;
      if (!qq || answered.current || e.type !== 'noteon') return;
      if (qq.kind === 'interval') {
        const [low, high] = questionPitches(qq);
        if (e.pitch === high) finish(true, `✓ ${writtenLabel(qq.high, s.naming)}`);
        else if (e.pitch !== low) finish(false, `${t('readingYouPlayed')} ${pitchText(e.pitch)} · ${t('readingItIs')} ${writtenLabel(qq.high, s.naming)}`);
      } else {
        // Evaluate once the chord has had a moment to be completed.
        window.setTimeout(() => {
          const cur = qRef.current;
          if (!cur || cur.kind !== 'chord' || answered.current) return;
          const held = [...inputBus.held.keys()];
          if (playsChord(cur, held)) finish(true, `✓ ${chordName(cur)}`);
          else if (held.length >= 3) {
            const m = detectChord(held);
            finish(false, `${t('readingYouPlayed')} ${m ? chordLabel(m, s.naming) : held.length + ' ' + t('notes')} · ${t('readingItIs')} ${chordName(cur)}`);
          }
        }, 120);
      }
    });
    // Computer keyboard: for intervals the note name is enough.
    setKeyboardResolver((raw) => {
      const qq = qRef.current;
      if (!qq || qq.kind !== 'interval' || !settings.get().keyboardFollow) return [];
      const high = noteToPitch(qq.high);
      return (raw - high) % 12 === 0 ? [high] : [];
    });
    return () => { off(); setKeyboardResolver(null); };
  }, [running, mode]);

  const pitchText = (p: number) => {
    const names = s.naming === 'solfege' ? ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'] : ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    return names[p % 12] + (Math.floor(p / 12) - 1);
  };

  // ---- recognize / ear answers ----
  const answerInterval = (id: string) => {
    const qq = qRef.current as IntervalQ;
    finish(id === qq.def.id, id === qq.def.id ? `✓ ${intName(id)}` : `✗ ${t('readingItIs')} ${correctText(qq)}`);
  };
  const answerChord = (qid: string) => {
    const qq = qRef.current as ChordQ;
    if (mode === 'ear') { finish(qid === qq.def.id, qid === qq.def.id ? `✓ ${quality(qid)}` : `✗ ${t('readingItIs')} ${quality(qq.def.id)}`); return; }
    const okRoot = root.letter === qq.root.letter && root.acc === qq.root.acc;
    const okInv = !(prefs as typeof st.chords).inversions || inv === qq.inversion;
    const ok = okRoot && qid === qq.def.id && okInv;
    finish(ok, ok ? `✓ ${chordName(qq)}` : `✗ ${t('readingItIs')} ${chordName(qq)}`);
  };

  const done = !running && results.length > 0;
  const okCount = results.filter((r) => r.ok).length;
  const weakest = deck.filter((c) => st.stats[c.id]).sort((a, b) => st.stats[a.id].box - st.stats[b.id].box).slice(0, 4);
  const title = mode === 'ear' ? t('exEar') : kind === 'intervals' ? t('exIntervals') : t('exChords');
  const prompt = (() => {
    if (!q) return '';
    if (mode === 'ear') return t('earPrompt');
    if (mode === 'recognize') return q.kind === 'interval' ? t('whichInterval') : t('whichChord');
    return q.kind === 'interval'
      ? `${t('playA')} ${intName(q.def.id)} ${t('above')} ${writtenLabel(q.low, s.naming)}`
      : `${t('play')}: ${chordName(q)}`;
  })();

  return (
    <div className="free">
      <div className="container" style={{ paddingBottom: 8, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="btn ghost icon" onClick={back} aria-label={t('back')}>←</button>
          <h1 style={{ margin: 0 }}>{title}</h1>
          <div className="spacer" />
          {running && <span className="muted">{results.length + 1} / {SESSION}</span>}
        </div>

        {!running && (
          <>
            {done && (
              <div className="card" style={{ padding: 16, margin: '14px 0' }}>
                <div className="big-score">{Math.round((okCount / results.length) * 100)}%</div>
                <div className="muted small">{okCount} / {results.length}</div>
              </div>
            )}
            <div className="card" style={{ marginTop: 14 }}>
              {!forceMode && (
                <Row label={t('exMode')}>
                  <Seg value={prefs.mode} onChange={(v) => setPrefs({ mode: v })}
                    options={[['recognize', t('modeRecognize')], ['play', t('modePlay')], ['ear', t('modeEar')]]} />
                </Row>
              )}
              {forceMode === 'ear' && (
                <Row label={t('exWhat')}>
                  <Seg value={kind} onChange={(v) => { location.hash = `#/exercises/ear-${v}`; }} options={[['intervals', t('exIntervals')], ['chords', t('exChords')]]} />
                </Row>
              )}
              <Row label={t('exLevel')} help={kind === 'intervals' ? t('exLevelIntHelp') : t('exLevelChordHelp')}>
                <Seg value={prefs.all ? 'all' : 'basic'} onChange={(v) => setPrefs({ all: v === 'all' })} options={[['basic', t('levelBasic')], ['all', t('levelAll')]]} />
              </Row>
              {kind === 'chords' && mode !== 'ear' && (
                <Row label={t('exInversions')}>
                  <Switch checked={(prefs as typeof st.chords).inversions} onChange={(v) => setPrefs({ inversions: v } as never)} />
                </Row>
              )}
              {mode !== 'ear' && (
                <Row label={t('readingAccidentals')}>
                  <Switch checked={prefs.accidentals} onChange={(v) => setPrefs({ accidentals: v })} />
                </Row>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
              <button className="btn primary" onClick={start}>▶ {done ? t('again') : `${t('readingStartShort')} (${SESSION})`}</button>
            <PathNextButton label={t('next')} />
            </div>
            {weakest.length > 0 && (
              <p className="small">{t('readingWeakest')}: {weakest.map((c) => <span key={c.id} className="pill" style={{ marginRight: 6 }}>{cardName(c.id)}</span>)}</p>
            )}
          </>
        )}

        {running && q && (
          <div className="reading-stage">
            {mode === 'ear' ? (
              <button className="btn big-listen" onClick={() => listen()}>🔊 {t('listenAgain')}</button>
            ) : (
              <Staff clef="treble" note={null}
                notes={mode === 'play' && q.kind === 'interval' ? [q.low] : mode === 'play' ? [] : q.kind === 'interval' ? [q.low, q.high] : q.notes}
                layout={q.kind === 'interval' ? 'melodic' : 'chord'}
                state={answer ? (answer.ok ? 'ok' : 'bad') : 'idle'} />
            )}
            <div className="reading-feedback" style={{ color: answer ? (answer.ok ? 'var(--ok)' : 'var(--bad)') : undefined }}>
              {answer ? answer.text : <span className="muted">{prompt}</span>}
            </div>
            {mode !== 'play' && !answer && q.kind === 'interval' && (
              <div className="answer-grid">
                {deck.map((c) => { const id = c.id.split(':')[1]; return <button key={id} className="btn" onClick={() => answerInterval(id)}>{intName(id)}</button>; })}
              </div>
            )}
            {mode !== 'play' && !answer && q.kind === 'chord' && (
              <>
                {mode === 'recognize' && (
                  <div className="answer-grid">
                    {LETTERS.map((l) => (
                      <button key={l} className="btn" aria-pressed={root.letter === l} style={root.letter === l ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                        onClick={() => setRoot({ ...root, letter: l })}>{writtenLabel({ letter: l, acc: '', octave: 4 }, s.naming, false)}</button>
                    ))}
                    <Seg value={root.acc} onChange={(v) => setRoot({ ...root, acc: v })} options={[['b', '♭'], ['', '♮'], ['#', '♯']]} />
                    {(prefs as typeof st.chords).inversions && (
                      <Seg value={inv} onChange={setInv} options={[[0, t('invRoot')], [1, t('inv1')], [2, t('inv2')]]} />
                    )}
                  </div>
                )}
                <div className="answer-grid">
                  {CHORDS.filter((d) => prefs.all || d.basic).map((d) => (
                    <button key={d.id} className="btn primary" disabled={mode === 'recognize' && !root.letter} onClick={() => answerChord(d.id)}>{quality(d.id)}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <div className="free-stage" style={{ display: 'flex' }}>
        <Stage range={[48, 84]} naming={s.naming} labels={false} keyboardFraction={1} />
      </div>
    </div>
  );
}
