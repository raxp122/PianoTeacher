import { settings } from '../state/settings';
import { PathNextButton } from './pathFlow';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { createStore } from '../state/store';
import { generateBars, onsets, scoreTaps, type RhythmScore, type RToken } from '../theory/rhythm';
import { Row, Seg, Switch } from './controls';
import { emitDone } from '../path/events';

export const rhythmPrefs = createStore('pt.rhythm', { level: 1, bars: 1, bpm: 70, metronome: true });

const BEAT_W = 84;
const LEFT = 56;
const LINE_Y = 62;

/** Rhythm notation on a single line: heads, stems, beams, flags, dots, rests. */
function RhythmStaff({ bars, states, taps, bpm }: { bars: RToken[][]; states: ('idle' | 'ok' | 'bad')[]; taps: number[]; bpm: number }) {
  const beats = bars.length * 4;
  const W = LEFT + beats * BEAT_W + 16;
  const xOf = (b: number) => LEFT + b * BEAT_W + 14;
  const items: { t: RToken; pos: number; idx: number }[] = [];
  let pos = 0;
  let ni = 0;
  for (const bar of bars) for (const t of bar) { items.push({ t, pos, idx: t.rest ? -1 : ni++ }); pos += t.beats; }
  const color = (i: number) => (i < 0 ? 'var(--text)' : states[i] === 'ok' ? 'var(--ok)' : states[i] === 'bad' ? 'var(--bad)' : 'var(--text)');
  // Beam groups: consecutive notes shorter than a beat within the same beat.
  const groups: (typeof items)[] = [];
  for (const it of items) {
    if (it.t.rest || it.t.beats >= 1) continue;
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    if (prev && Math.floor(prev.pos + 1e-6) === Math.floor(it.pos + 1e-6) && Math.abs(prev.pos + prev.t.beats - it.pos) < 1e-6) g.push(it);
    else groups.push([it]);
  }
  const stemTop = LINE_Y - 38;
  const sx = (it: (typeof items)[number]) => xOf(it.pos) + 6.5;
  return (
    <svg viewBox={`0 0 ${W} 120`} className="rhythm-staff" role="img" aria-label="rhythm">
      <line x1={8} x2={W - 8} y1={LINE_Y} y2={LINE_Y} stroke="var(--muted)" strokeWidth={1.4} />
      <text x={20} y={LINE_Y - 4} fontSize={22} fontWeight={700} fill="var(--text)" fontFamily="serif">4</text>
      <text x={20} y={LINE_Y + 18} fontSize={22} fontWeight={700} fill="var(--text)" fontFamily="serif">4</text>
      {bars.map((_, b) => (
        <line key={b} x1={LEFT + (b + 1) * 4 * BEAT_W} x2={LEFT + (b + 1) * 4 * BEAT_W} y1={LINE_Y - 16} y2={LINE_Y + 16} stroke="var(--text)" strokeWidth={b === bars.length - 1 ? 3 : 1.4} />
      ))}
      {items.map((it, k) => {
        const x = xOf(it.pos);
        const c = color(it.idx);
        if (it.t.rest) {
          const b = it.t.beats;
          if (b >= 4) return <rect key={k} x={x - 7} y={LINE_Y} width={16} height={6} fill={c} />;
          if (b >= 2) return <rect key={k} x={x - 7} y={LINE_Y - 6} width={16} height={6} fill={c} />;
          if (b >= 1) return <path key={k} d={`M${x - 3},${LINE_Y - 16} l7,9 l-6,6 l7,9 c-6,-3 -10,0 -5,6`} stroke={c} strokeWidth={2.4} fill="none" strokeLinecap="round" />;
          return <g key={k}><circle cx={x - 2} cy={LINE_Y - 7} r={3} fill={c} /><path d={`M${x - 2},${LINE_Y - 5} q6,1 8,-4 l-6,18`} stroke={c} strokeWidth={1.8} fill="none" /></g>;
        }
        const hollow = it.t.beats >= 2;
        const beamed = groups.some((g) => g.length > 1 && g.includes(it));
        const flags = !beamed && it.t.beats < 1 ? (it.t.beats <= 0.25 ? 2 : 1) : 0;
        return (
          <g key={k}>
            <ellipse cx={x} cy={LINE_Y} rx={7.5} ry={5.2} transform={`rotate(-20 ${x} ${LINE_Y})`} fill={hollow ? 'none' : c} stroke={c} strokeWidth={hollow ? 2 : 0} />
            {it.t.dotted && <circle cx={x + 13} cy={LINE_Y - 3} r={2.2} fill={c} />}
            {it.t.beats < 4 && <line x1={x + 6.5} x2={x + 6.5} y1={LINE_Y - 2} y2={stemTop} stroke={c} strokeWidth={1.6} />}
            {Array.from({ length: flags }, (_, f) => (
              <path key={f} d={`M${x + 6.5},${stemTop + f * 8} q12,8 6,22`} stroke={c} strokeWidth={1.8} fill="none" />
            ))}
          </g>
        );
      })}
      {groups.filter((g) => g.length > 1).map((g, k) => {
        const x0 = sx(g[0]);
        const x1 = sx(g[g.length - 1]);
        const sub: ReactElement[] = [];
        // Secondary beams for sixteenths (and stubs next to dotted eighths).
        g.forEach((it, i) => {
          if (it.t.beats > 0.25 + 1e-6) return;
          const nb = g[i + 1];
          if (nb && nb.t.beats <= 0.25 + 1e-6) sub.push(<rect key={`s${i}`} x={sx(it)} y={stemTop + 8} width={sx(nb) - sx(it)} height={5} fill="var(--text)" />);
          else if (!(g[i - 1] && g[i - 1].t.beats <= 0.25 + 1e-6)) {
            const dir = nb ? 1 : -1;
            sub.push(<rect key={`s${i}`} x={dir > 0 ? sx(it) : sx(it) - 10} y={stemTop + 8} width={10} height={5} fill="var(--text)" />);
          }
        });
        return <g key={`b${k}`}><rect x={x0} y={stemTop} width={x1 - x0 + 1.6} height={5} fill="var(--text)" />{sub}</g>;
      })}
      {/* Your taps (seconds -> beats) on a strip under the line */}
      {taps.map((tt, i) => {
        const b = tt / (60 / bpm);
        if (b < -0.5 || b > beats + 0.5) return null;
        return <line key={`t${i}`} x1={xOf(b)} x2={xOf(b)} y1={LINE_Y + 28} y2={LINE_Y + 44} stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" />;
      })}
      {taps.length > 0 && onsets(bars).map((ob, i) => <circle key={`o${i}`} cx={xOf(ob)} cy={LINE_Y + 36} r={3} fill="var(--muted)" />)}
    </svg>
  );
}

type Phase = 'idle' | 'count' | 'play' | 'done';

export function RhythmTrainer({ back }: { back: () => void }) {
  const t = useT();
  const p = rhythmPrefs.use();
  const [bars, setBars] = useState<RToken[][]>(() => generateBars(p.level, p.bars));
  const [phase, setPhase] = useState<Phase>('idle');
  const [beat, setBeat] = useState(-1);
  const [taps, setTaps] = useState<number[]>([]);
  const [score, setScore] = useState<RhythmScore | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const startPerf = useRef(0);
  const timers = useRef<number[]>([]);
  const tapsRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  const newRhythm = () => { clear(); setBars(generateBars(p.level, p.bars)); setPhase('idle'); setTaps([]); setScore(null); setBeat(-1); };
  useEffect(newRhythm, [p.level, p.bars]);

  /** Schedule count-in (+ optional metronome and rhythm sound); returns perf time of beat 0. */
  const schedule = (withRhythm: boolean) => {
    synth.unlock();
    const spb = 60 / p.bpm;
    const total = bars.length * 4;
    const a0 = synth.currentTime + 0.15 + 4 * spb; // audio time of the first downbeat
    const perf0 = performance.now() + (a0 - synth.currentTime) * 1000;
    for (let k = -4; k < (withRhythm || p.metronome ? total : 0); k++) {
      if (k >= 0 && !p.metronome && !withRhythm) break;
      if (k < 0 || p.metronome) synth.click(k % 4 === 0 || k === -4 ? 0 : 1, a0 + k * spb);
    }
    for (let k = -4; k < total; k++) timers.current.push(window.setTimeout(() => setBeat(k), Math.max(0, perf0 + k * spb * 1000 - performance.now())));
    if (withRhythm) {
      let pos = 0;
      for (const bar of bars) for (const tk of bar) {
        if (!tk.rest) {
          const when = a0 + pos * spb;
          synth.noteOn(72, 90, `rh:${pos}`, when);
          synth.noteOff(72, `rh:${pos}`, when + Math.min(tk.beats * spb * 0.8, 0.5));
        }
        pos += tk.beats;
      }
    }
    return { perf0, end: perf0 + (total + 0.6) * spb * 1000 };
  };

  const listen = () => { clear(); setScore(null); setTaps([]); const { end } = schedule(true); timers.current.push(window.setTimeout(() => setBeat(-1), end - performance.now())); };

  const go = () => {
    clear();
    setScore(null);
    tapsRef.current = [];
    setTaps([]);
    const { perf0, end } = schedule(false);
    startPerf.current = perf0;
    setPhase('count');
    timers.current.push(window.setTimeout(() => setPhase('play'), perf0 - performance.now() - (60 / p.bpm) * 500));
    timers.current.push(window.setTimeout(() => {
      const s = scoreTaps(onsets(bars), tapsRef.current, p.bpm);
      setScore(s);
      setPhase('done');
      setBeat(-1);
      setHistory((h) => [...h, s.accuracy]);
      emitDone({ kind: 'rhythm', level: p.level, accuracy: s.accuracy });
    }, end - performance.now()));
  };

  const tap = () => {
    if (phaseRef.current !== 'play' && phaseRef.current !== 'count') return;
    const tt = (performance.now() - settings.get().inputLatencyMs - startPerf.current) / 1000;
    tapsRef.current = [...tapsRef.current, tt];
    setTaps(tapsRef.current);
  };

  useEffect(() => inputBus.subscribe((e) => { if (e.type === 'noteon') tap(); }), []);

  // Handy for debugging from the browser console.
  (window as unknown as { __ptRhythm?: unknown }).__ptRhythm = { onsets: onsets(bars), bpm: p.bpm, start: () => startPerf.current };

  const states: ('idle' | 'ok' | 'bad')[] = score ? score.offsets.map((o) => (o === null ? 'bad' : 'ok')) : [];
  const timedOffsets = score ? score.offsets.filter((o): o is number => o !== null) : [];
  const mean = timedOffsets.length ? timedOffsets.reduce((a, b) => a + b, 0) / timedOffsets.length : 0;
  const avg = history.length ? history.reduce((a, b) => a + b, 0) / history.length : 0;

  return (
    <div className="container">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="btn ghost icon" onClick={back} aria-label={t('back')}>←</button>
        <h1 style={{ margin: 0 }}>{t('exRhythm')}</h1>
        <div className="spacer" />
        {history.length > 0 && <span className="muted small">{history.length} · {t('average')} {Math.round(avg * 100)}%</span>}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <Row label={t('exLevel')} help={t('rhythmLevelHelp')}>
          <Seg value={p.level} onChange={(v) => rhythmPrefs.set({ level: v })} options={[[1, '1'], [2, '2'], [3, '3'], [4, '4']]} />
        </Row>
        <Row label={t('bars')}><Seg value={p.bars} onChange={(v) => rhythmPrefs.set({ bars: v })} options={[[1, '1'], [2, '2']]} /></Row>
        <Row label={<>{t('bpm')} <b>{p.bpm}</b></>}>
          <input type="range" min={40} max={140} step={2} value={p.bpm} onChange={(e) => rhythmPrefs.set({ bpm: Number(e.target.value) })} />
        </Row>
        <Row label={t('rhythmMetronome')}><Switch checked={p.metronome} onChange={(v) => rhythmPrefs.set({ metronome: v })} /></Row>
      </div>

      <div className="rhythm-box">
        <div className="beat-dots" aria-hidden="true" style={{ justifyContent: 'center', marginBottom: 6 }}>
          {[0, 1, 2, 3].map((i) => <i key={i} className={phase !== 'idle' && phase !== 'done' && ((beat % 4) + 4) % 4 === i ? (beat < 0 ? 'on down' : 'on') : ''} />)}
        </div>
        <RhythmStaff bars={bars} states={states} taps={taps} bpm={p.bpm} />
        <div className="reading-feedback" style={{ textAlign: 'center', color: score ? (score.accuracy >= 0.8 ? 'var(--ok)' : 'var(--bad)') : undefined }}>
          {phase === 'count' && <span className="muted">{t('rhythmCount')}</span>}
          {phase === 'play' && <span>{t('rhythmTapNow')}</span>}
          {phase === 'idle' && <span className="muted">{t('rhythmHelp')}</span>}
          {score && (
            <>
              {Math.round(score.accuracy * 100)}% · {score.hits}/{score.offsets.length}
              {score.extra > 0 && ` · ${score.extra} ${t('rhythmExtra')}`}
              {timedOffsets.length > 0 && <span className="muted small"> · {Math.abs(mean) < 25 ? t('rhythmOnTime') : mean > 0 ? `${t('rhythmLate')} ${Math.round(mean)} ms` : `${t('rhythmEarly')} ${Math.round(-mean)} ms`}</span>}
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <button className="btn" onClick={listen} disabled={phase === 'count' || phase === 'play'}>🔊 {t('listenAgain')}</button>
          <button className="btn primary" onClick={go} disabled={phase === 'count' || phase === 'play'}>▶ {score ? t('rhythmRetry') : t('readingStartShort')}</button>
            <PathNextButton label={t('next')} />
          <button className="btn" onClick={newRhythm} disabled={phase === 'count' || phase === 'play'}>↻ {t('rhythmNew')}</button>
        </div>
        <button className="tap-pad" onPointerDown={(e) => { e.preventDefault(); tap(); }}>{t('rhythmTap')}</button>
      </div>
    </div>
  );
}
