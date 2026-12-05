import { useRef, useState } from 'react';
import { PathNextButton } from './pathFlow';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { techId } from '../songs/technique';
import { practicePrefs } from '../state/practice';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import { alteredLetters, CIRCLE, keyLabel, KEY_SIGS, tonicPc } from '../theory/keys';
import { grade, type CardStat } from '../theory/reading';
import { Row, Seg, Switch } from './controls';
import { Staff } from './Staff';
import { emitDone } from '../path/events';

export const keysStore = createStore('pt.keys', {
  tab: 'circle' as 'circle' | 'quiz',
  all: false,
  minor: false,
  bass: false,
  stats: {} as Record<string, CardStat>,
});

const SESSION = 15;
const WEIGHT = [0, 8, 4, 2, 1, 0.5];

export function KeysPage({ go }: { go: (r: string) => void }) {
  const t = useT();
  const { naming } = settings.use();
  const st = keysStore.use();
  return (
    <div className="container">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn ghost icon" onClick={() => go('exercises')} aria-label={t('back')}>←</button>
        <h1 style={{ margin: 0 }}>{t('exKeys')}</h1>
        <div className="spacer" />
        <Seg value={st.tab} onChange={(v) => keysStore.set({ tab: v })} options={[['circle', t('keysCircle')], ['quiz', t('keysQuiz')]]} />
      </div>
      {st.tab === 'circle' ? <Circle naming={naming} go={go} /> : <Quiz naming={naming} />}
    </div>
  );
}

function playChord(n: number, minor: boolean) {
  synth.unlock();
  const root = 48 + tonicPc(n, minor);
  [root, root + (minor ? 3 : 4), root + 7, root + 12].forEach((p, i) => window.setTimeout(() => synth.play(p, 80, 1.4, `ks:${p}`), i * 70));
}

function Circle({ naming, go }: { naming: 'solfege' | 'letter'; go: (r: string) => void }) {
  const t = useT();
  const { lang } = settings.use();
  const [sel, setSel] = useState(0);
  const [minor, setMinor] = useState(false);
  const R1 = 150;
  const R2 = 105;
  const R3 = 62;
  const cx = 170;
  const cy = 170;
  const pick = (n: number, m: boolean) => { setSel(n); setMinor(m); playChord(n, m); };
  const count = sel === 0 ? t('keysNone') : `${Math.abs(sel)} ${sel > 0 ? '♯' : '♭'}`;
  const accName = (l: string) => {
    const sol: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
    return (naming === 'solfege' ? sol[l] : l) + (sel > 0 ? '♯' : '♭');
  };
  return (
    <div className="keys-layout">
      <svg viewBox="0 0 340 340" className="circle5" role="img" aria-label={t('keysCircle')}>
        {CIRCLE.map((n, i) => {
          const a0 = ((i - 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
          const a1 = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
          const arc = (r1: number, r2: number) =>
            `M${cx + r1 * Math.cos(a0)},${cy + r1 * Math.sin(a0)} A${r1},${r1} 0 0 1 ${cx + r1 * Math.cos(a1)},${cy + r1 * Math.sin(a1)} L${cx + r2 * Math.cos(a1)},${cy + r2 * Math.sin(a1)} A${r2},${r2} 0 0 0 ${cx + r2 * Math.cos(a0)},${cy + r2 * Math.sin(a0)} Z`;
          const am = (i / 12) * Math.PI * 2 - Math.PI / 2;
          const on = sel === n;
          return (
            <g key={n}>
              <path d={arc(R1, R2)} className={`seg5 ${on && !minor ? 'on' : ''}`} onClick={() => pick(n, false)} />
              <path d={arc(R2, R3)} className={`seg5 inner ${on && minor ? 'on' : ''}`} onClick={() => pick(n, true)} />
              <text x={cx + 128 * Math.cos(am)} y={cy + 128 * Math.sin(am) + 5} textAnchor="middle" className="lbl5" pointerEvents="none">
                {keyLabel(n, false, naming)}{n === 6 ? `/${keyLabel(-6, false, naming)}` : ''}
              </text>
              <text x={cx + 84 * Math.cos(am)} y={cy + 84 * Math.sin(am) + 4} textAnchor="middle" className="lbl5 small" pointerEvents="none">
                {keyLabel(n, true, naming)}m
              </text>
              <text x={cx + 162 * Math.cos(am)} y={cy + 162 * Math.sin(am) + 4} textAnchor="middle" className="lbl5 tiny" pointerEvents="none">
                {n === 0 ? '' : `${Math.abs(n)}${n > 0 ? '♯' : '♭'}`}
              </text>
            </g>
          );
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" className="lbl5 center">{keyLabel(sel, minor, naming)}</text>
        <text x={cx} y={cy + 16} textAnchor="middle" className="lbl5 tiny">{minor ? t('q_min') : t('q_maj')}</text>
      </svg>
      <div className="keys-info">
        <Staff clef="treble" note={null} keySig={sel} />
        <p className="small" style={{ margin: '4px 0' }}>
          <b>{keyLabel(sel, minor, naming)} {minor ? t('q_min') : t('q_maj')}</b> · {count}
          {sel !== 0 && <> · {alteredLetters(sel).map(accName).join(' ')}</>}
        </p>
        <p className="muted small" style={{ marginTop: 0 }}>
          {t('keysRelative')}: <b>{keyLabel(sel, !minor, naming)} {minor ? t('q_maj') : t('q_min')}</b>
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => playChord(sel, minor)}>🔊 {t('keysListen')}</button>
          <button className="btn primary" onClick={() => {
            practicePrefs.set({ metronome: practicePrefs.get().metronome === 'off' ? 'beat' : practicePrefs.get().metronome });
            go(`play/${encodeURIComponent(techId({ type: minor ? 'harmonic-minor' : 'major', root: tonicPc(sel, minor), octaves: 1, sub: 1, bpm: 70 }))}`);
          }}>▶ {t('keysPracticeScale')}</button>
        </div>
        <p className="muted small">{t(lang === 'it' ? 'keysTipIt' : 'keysTipEn')}</p>
      </div>
    </div>
  );
}

function Quiz({ naming }: { naming: 'solfege' | 'letter' }) {
  const t = useT();
  const st = keysStore.use();
  const sigs = KEY_SIGS.filter((n) => st.all || Math.abs(n) <= 3);
  const [running, setRunning] = useState(false);
  const [q, setQ] = useState<{ n: number; minor: boolean; clef: 'treble' | 'bass' } | null>(null);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);
  const results = useRef<boolean[]>([]);
  const [count, setCount] = useState(0);
  const last = useRef('');

  const cardId = (n: number, minor: boolean) => `ks:${n}:${minor ? 'min' : 'maj'}`;
  const next = () => {
    const cards = sigs.flatMap((n) => (st.minor ? [false, true] : [false]).map((m) => ({ n, minor: m })));
    const w = cards.map((c) => { const id = cardId(c.n, c.minor); if (id === last.current) return 0; const s = keysStore.get().stats[id]; return s ? WEIGHT[Math.max(1, Math.min(5, Math.floor(s.box)))] : 5; });
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    let c = cards[0];
    for (let i = 0; i < cards.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) { c = cards[i]; break; } }
    last.current = cardId(c.n, c.minor);
    setQ({ ...c, clef: st.bass && Math.random() < 0.5 ? 'bass' : 'treble' });
    setAnswer(null);
  };
  const start = () => { results.current = []; setCount(0); setRunning(true); next(); };
  const respond = (n: number) => {
    if (!q || answer) return;
    const ok = n === q.n;
    const id = cardId(q.n, q.minor);
    keysStore.set({ stats: { ...keysStore.get().stats, [id]: grade(keysStore.get().stats[id], ok, 1000) } });
    setAnswer({ ok, text: `${ok ? '✓' : `✗ ${t('readingItIs')}`} ${keyLabel(q.n, q.minor, naming)} ${q.minor ? t('q_min') : t('q_maj')}` });
    results.current.push(ok);
    setCount(results.current.length);
    window.setTimeout(() => {
      if (results.current.length >= SESSION) {
        setRunning(false);
        setQ(null);
        emitDone({ kind: 'keys', all: keysStore.get().all, minor: keysStore.get().minor, accuracy: results.current.filter(Boolean).length / results.current.length });
      } else next();
    }, ok ? 700 : 1800);
  };
  const ok = results.current.filter(Boolean).length;
  return (
    <>
      {!running && (
        <>
          {count > 0 && (
            <div className="card" style={{ padding: 16, margin: '14px 0' }}>
              <div className="big-score">{Math.round((ok / count) * 100)}%</div>
              <div className="muted small">{ok} / {count}</div>
            </div>
          )}
          <div className="card" style={{ marginTop: 14 }}>
            <Row label={t('exLevel')} help={t('keysLevelHelp')}>
              <Seg value={st.all ? 'all' : 'basic'} onChange={(v) => keysStore.set({ all: v === 'all' })} options={[['basic', t('levelBasic')], ['all', t('levelAll')]]} />
            </Row>
            <Row label={t('keysAlsoMinor')}><Switch checked={st.minor} onChange={(v) => keysStore.set({ minor: v })} /></Row>
            <Row label={t('keysAlsoBass')}><Switch checked={st.bass} onChange={(v) => keysStore.set({ bass: v })} /></Row>
          </div>
          <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
            <button className="btn primary" onClick={start}>▶ {count ? t('again') : `${t('readingStartShort')} (${SESSION})`}</button>
            <PathNextButton label={t('next')} />
          </div>
        </>
      )}
      {running && q && (
        <div className="reading-stage">
          <div className="muted" style={{ alignSelf: 'flex-end' }}>{count + 1} / {SESSION}</div>
          <Staff clef={q.clef} note={null} keySig={q.n} />
          <div className="reading-feedback" style={{ color: answer ? (answer.ok ? 'var(--ok)' : 'var(--bad)') : undefined }}>
            {answer ? answer.text : <span className="muted">{q.minor ? t('keysWhichMinor') : t('keysWhichMajor')}</span>}
          </div>
          {!answer && (
            <div className="answer-grid">
              {sigs.map((n) => <button key={n} className="btn" onClick={() => respond(n)}>{keyLabel(n, q.minor, naming)}</button>)}
            </div>
          )}
        </div>
      )}
    </>
  );
}
