import { useEffect, useMemo, useRef, useState } from 'react';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import { DICT_LEVELS, dictationScore, makeDictation, sameNote, tonicChord, type Dictation } from '../theory/dictation';
import { emitDone } from '../path/events';
import { Row, Seg, Switch } from './controls';
import { Stage, type Scene } from './Stage';
import { PathNextButton } from './pathFlow';
import type { Hand } from '../songs/types';

export const dictationStore = createStore('pt.dictation', {
  level: 2,
  firstHint: true,
  exactOctave: false,
  best: {} as Record<number, number>,
});

const SESSION = 10;
const NOTE_SEC = 0.55;
const MAX_TRIES = 3;

type Phase = 'listening' | 'answer' | 'solved' | 'revealed';

export function DictationTrainer({ back }: { back: () => void }) {
  const t = useT();
  const s = settings.use();
  const prefs = dictationStore.use();
  const [running, setRunning] = useState(false);
  const [d, setD] = useState<Dictation | null>(null);
  const [pos, setPos] = useState(0);
  const [tries, setTries] = useState(1);
  const [phase, setPhase] = useState<Phase>('listening');
  const [bad, setBad] = useState(false);
  const [scores, setScores] = useState<number[]>([]);
  const timers = useRef<number[]>([]);
  const st = useRef({ d: null as Dictation | null, pos: 0, tries: 1, phase: 'listening' as Phase, scores: [] as number[] });
  st.current = { ...st.current, d, pos, tries, phase };

  const clearTimers = () => { timers.current.forEach((x) => window.clearTimeout(x)); timers.current = []; };
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  useEffect(() => () => clearTimers(), []);

  const names = s.naming === 'solfege'
    ? ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si']
    : ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const noteName = (p: number, octave = true) => names[p % 12] + (octave ? String(Math.floor(p / 12) - 1) : '');
  const keyName = (dd: Dictation) => `${names[dd.tonic % 12]} ${dd.minor ? t('dictMinor') : t('dictMajor')}`;

  /** Reference chord, then the melody; the answer is taken once it has finished. */
  const present = (dd: Dictation, withChord: boolean, then: Phase = 'answer') => {
    clearTimers();
    synth.unlock();
    setPhase('listening');
    let at = 0;
    if (withChord) {
      tonicChord(dd).forEach((p) => synth.play(p, 70, 0.9, `dict:c${p}`));
      at = 1100;
    }
    dd.pitches.forEach((p, i) => later(at + i * NOTE_SEC * 1000, () => synth.play(p, 90, NOTE_SEC * 0.95, `dict:${i}`)));
    later(at + dd.pitches.length * NOTE_SEC * 1000, () => setPhase(then));
  };

  const next = () => {
    const dd = makeDictation(dictationStore.get().level);
    setD(dd); setPos(0); setTries(1); setBad(false);
    present(dd, true);
  };

  const start = () => {
    setScores([]); st.current.scores = [];
    setRunning(true);
    next();
  };

  const record = (score: number) => {
    const res = [...st.current.scores, score];
    st.current.scores = res;
    setScores(res);
    return res;
  };

  const advance = (res: number[]) => {
    if (res.length < SESSION) { next(); return; }
    clearTimers();
    setRunning(false); setD(null);
    const acc = res.reduce((a, b) => a + b, 0) / res.length;
    const p = dictationStore.get();
    if (acc > (p.best[p.level] ?? 0)) dictationStore.set({ best: { ...p.best, [p.level]: acc } });
    emitDone({ kind: 'dictation', level: p.level, accuracy: acc });
  };

  const reveal = () => {
    const cur = st.current;
    if (!cur.d || cur.phase === 'solved' || cur.phase === 'revealed') return;
    record(0);
    present(cur.d, false, 'revealed');
    setPos(cur.d.pitches.length);
  };

  // Played notes: each one must be the next note of the melody.
  useEffect(() => {
    if (!running) return;
    return inputBus.subscribe((e) => {
      const cur = st.current;
      if (e.type !== 'noteon' || !cur.d || cur.phase !== 'answer') return;
      const exact = dictationStore.get().exactOctave;
      if (sameNote(e.pitch, cur.d.pitches[cur.pos], exact)) {
        setBad(false);
        const np = cur.pos + 1;
        setPos(np);
        st.current.pos = np;
        if (np === cur.d.pitches.length) {
          setPhase('solved');
          st.current.phase = 'solved';
          const res = record(dictationScore(cur.tries, false));
          later(900, () => advance(res));
        }
        return;
      }
      setBad(true);
      if (cur.tries >= MAX_TRIES) { reveal(); return; }
      setTries(cur.tries + 1); setPos(0);
      st.current.tries = cur.tries + 1; st.current.pos = 0;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  // Keyboard hints: the first note (if asked) before you start; the whole melody once revealed.
  const scene = useMemo((): Scene => ({
    draw: () => {},
    keyHints: () => {
      const m = new Map<number, Hand>();
      const cur = st.current;
      if (!cur.d) return m;
      if (cur.phase === 'revealed') cur.d.pitches.forEach((p) => m.set(p, 'R'));
      else if (cur.phase === 'answer' && cur.pos === 0 && dictationStore.get().firstHint && cur.d.pitches.length > 1) m.set(cur.d.pitches[0], 'R');
      return m;
    },
  }), []);

  const done = !running && scores.length > 0;
  const total = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const L = DICT_LEVELS[prefs.level - 1];
  const status = (() => {
    if (!d) return '';
    if (phase === 'listening') return t('dictListening');
    if (phase === 'solved') return `✓ ${t('dictSolved')}`;
    if (phase === 'revealed') return `${t('dictWas')}: ${d.pitches.map((p) => noteName(p)).join(' · ')}`;
    if (bad) return `✗ ${t('dictWrong')} (${t('dictTry')} ${tries}/${MAX_TRIES})`;
    return d.pitches.length === 1 ? t('dictPromptOne') : t('dictPrompt');
  })();

  return (
    <div className="free">
      <div className="container" style={{ paddingBottom: 8, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="btn ghost icon" onClick={() => { clearTimers(); back(); }} aria-label={t('back')}>←</button>
          <h1 style={{ margin: 0 }}>{t('exDictation')}</h1>
          <div className="spacer" />
          {running && <span className="muted">{Math.min(scores.length + (phase === 'solved' || phase === 'revealed' ? 0 : 1), SESSION)} / {SESSION}</span>}
        </div>

        {!running && (
          <>
            {done && (
              <div className="card" style={{ padding: 16, margin: '14px 0' }}>
                <div className="big-score">{Math.round(total * 100)}%</div>
                <div className="muted small">{t('dictLevel')} {prefs.level} · {t('dictBest')} {Math.round((prefs.best[prefs.level] ?? total) * 100)}%</div>
              </div>
            )}
            <p className="muted small" style={{ marginTop: 8 }}>{t('exDictationDesc')}</p>
            <div className="card" style={{ marginTop: 14 }}>
              <Row label={t('dictLevel')} help={t(`dictLevel${prefs.level}` as 'dictLevel1')}>
                <Seg value={prefs.level} onChange={(v) => dictationStore.set({ level: v })}
                  options={DICT_LEVELS.map((_, i) => [i + 1, String(i + 1)] as [number, string])} />
              </Row>
              {L.len > 1 && (
                <Row label={t('dictFirstHint')}>
                  <Switch checked={prefs.firstHint} onChange={(v) => dictationStore.set({ firstHint: v })} />
                </Row>
              )}
              <Row label={t('dictExactOctave')}>
                <Switch checked={prefs.exactOctave} onChange={(v) => dictationStore.set({ exactOctave: v })} />
              </Row>
            </div>
            <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
              <button className="btn primary" onClick={start}>▶ {done ? t('again') : `${t('readingStartShort')} (${SESSION})`}</button>
              <PathNextButton label={t('next')} />
            </div>
          </>
        )}

        {running && d && (
          <div className="reading-stage">
            <div className="muted small">{t('dictKey')}: <strong>{keyName(d)}</strong> · {t('dictNotes')}: {d.pitches.length}</div>
            <div className="dict-dots" aria-hidden>
              {d.pitches.map((p, i) => (
                <span key={i} className={`dict-dot${phase === 'revealed' ? ' shown' : i < pos ? ' ok' : ''}${bad && i === 0 && pos === 0 ? ' bad' : ''}`}>
                  {phase === 'revealed' || phase === 'solved' ? noteName(p, false) : i < pos ? '✓' : ''}
                </span>
              ))}
            </div>
            <div className="reading-feedback" style={{ color: phase === 'solved' ? 'var(--ok)' : bad || phase === 'revealed' ? 'var(--bad)' : undefined }}>
              {status}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn" disabled={phase === 'listening'} onClick={() => present(d, true, phase === 'revealed' ? 'revealed' : 'answer')}>🔊 {t('listenAgain')}</button>
              {phase !== 'revealed' && phase !== 'solved' && (
                <button className="btn ghost" disabled={phase === 'listening'} onClick={reveal}>{t('dictReveal')}</button>
              )}
              {phase === 'revealed' && (
                <button className="btn primary" onClick={() => advance(st.current.scores)}>{t('next')} →</button>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="free-stage" style={{ display: 'flex' }}>
        <Stage range={[48, 84]} scene={running ? scene : undefined} naming={s.naming} labels={false} keyboardFraction={1} />
      </div>
    </div>
  );
}
