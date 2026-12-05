import { useEffect, useMemo, useRef, useState } from 'react';
import { PathNextButton } from './pathFlow';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { setKeyboardResolver } from '../input/computerKeyboard';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import {
  buildDeck, grade, isAnswer, noteToPitch, pickCard, type Card, type CardStat, type Clef, type WrittenNote,
} from '../theory/reading';
import { Row, Seg, Switch } from './controls';
import { Stage } from './Stage';
import { Staff } from './Staff';
import { emitDone } from '../path/events';

type ClefMode = 'treble' | 'bass' | 'both';

export const readingStore = createStore('pt.reading', {
  clefMode: 'treble' as ClefMode,
  ledger: 1,
  accidentals: false,
  anyOctave: false,
  stats: {} as Record<string, CardStat>,
});

const SESSION = 20;

interface Result { card: Card; ok: boolean; ms: number }

/** Spell a played pitch for the ghost note (sharps), in the card's clef. */
function spell(pitch: number): WrittenNote {
  const names: [WrittenNote['letter'], WrittenNote['acc']][] = [
    ['C', ''], ['C', '#'], ['D', ''], ['D', '#'], ['E', ''], ['F', ''], ['F', '#'], ['G', ''], ['G', '#'], ['A', ''], ['A', '#'], ['B', ''],
  ];
  const [letter, acc] = names[((pitch % 12) + 12) % 12];
  return { letter, acc, octave: Math.floor(pitch / 12) - 1 };
}

export function ReadingTrainer({ back }: { back: () => void }) {
  const t = useT();
  const s = settings.use();
  const r = readingStore.use();
  const clefs: Clef[] = r.clefMode === 'both' ? ['treble', 'bass'] : [r.clefMode];
  const deck = useMemo(() => buildDeck({ clefs, ledger: r.ledger, accidentals: r.accidentals }), [r.clefMode, r.ledger, r.accidentals]);
  const [running, setRunning] = useState(false);
  const [card, setCard] = useState<Card | null>(null);
  const [state, setState] = useState<'idle' | 'ok' | 'bad'>('idle');
  const [ghost, setGhost] = useState<WrittenNote | null>(null);
  const [misses, setMisses] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const shownAt = useRef(0);
  const cardRef = useRef<Card | null>(null);
  cardRef.current = card;

  const next = (last: string | null) => {
    const c = pickCard(deck, readingStore.get().stats, last);
    setCard(c);
    setState('idle');
    setGhost(null);
    setMisses(0);
    shownAt.current = performance.now();
  };

  const start = () => {
    synth.unlock();
    setResults([]);
    setRunning(true);
    next(null);
  };

  // Answers from any input (MIDI, computer keyboard, on-screen keys).
  useEffect(() => {
    if (!running) return;
    return inputBus.subscribe((e) => {
      const c = cardRef.current;
      if (e.type !== 'noteon' || !c || state === 'ok') return;
      const ms = performance.now() - shownAt.current;
      if (isAnswer(c, e.pitch, readingStore.get().anyOctave)) {
        setState('ok');
        const firstTry = misses === 0;
        readingStore.set({ stats: { ...readingStore.get().stats, [c.id]: grade(readingStore.get().stats[c.id], firstTry, ms) } });
        const res = [...results, { card: c, ok: firstTry, ms }];
        setResults(res);
        window.setTimeout(() => {
          if (res.length >= SESSION) {
            setRunning(false);
            setCard(null);
            const p = readingStore.get();
            emitDone({ kind: 'reading', clefMode: p.clefMode, ledger: p.ledger, accidentals: p.accidentals, anyOctave: p.anyOctave, accuracy: res.filter((x) => x.ok).length / res.length });
          }
          else next(c.id);
        }, 450);
      } else {
        setState('bad');
        setGhost(spell(e.pitch));
        setMisses((m) => m + 1);
      }
    });
  }, [running, state, misses, results]);

  // Computer keyboard: the note name is what counts, any octave.
  useEffect(() => {
    if (!running) return;
    setKeyboardResolver((raw) => {
      const c = cardRef.current;
      if (!c || !settings.get().keyboardFollow) return [];
      const target = noteToPitch(c.note);
      return (raw - target) % 12 === 0 ? [target] : [];
    });
    return () => setKeyboardResolver(null);
  }, [running]);

  const range: [number, number] = r.clefMode === 'treble' ? [55, 88] : r.clefMode === 'bass' ? [33, 67] : [36, 84];
  const done = !running && results.length > 0;
  const okCount = results.filter((x) => x.ok).length;
  const avg = results.length ? results.reduce((a, x) => a + x.ms, 0) / results.length : 0;
  const weakest = deck
    .filter((c) => r.stats[c.id])
    .sort((a, b) => r.stats[a.id].box - r.stats[b.id].box || r.stats[b.id].seen - r.stats[a.id].seen)
    .slice(0, 5);
  // Name as written (D♭ stays D♭, not C♯).
  const SOL: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const label = (n: WrittenNote) =>
    (s.naming === 'solfege' ? SOL[n.letter] : n.letter) + (n.acc === '#' ? '♯' : n.acc === 'b' ? '♭' : '') + n.octave;

  return (
    <div className="free">
      <div className="container" style={{ paddingBottom: 8, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="btn ghost icon" onClick={back} aria-label={t('back')}>←</button>
          <h1 style={{ margin: 0 }}>{t('readingTitle')}</h1>
          <div className="spacer" />
          {running && <span className="muted">{results.length + 1} / {SESSION}</span>}
        </div>

        {!running && (
          <>
            {done && (
              <div className="card" style={{ padding: 16, margin: '14px 0' }}>
                <div className="big-score">{Math.round((okCount / results.length) * 100)}%</div>
                <div className="muted small">{t('readingFirstTry')} · {t('readingAvg')} {(avg / 1000).toFixed(1)} s</div>
              </div>
            )}
            <div className="card" style={{ marginTop: 14 }}>
              <Row label={t('readingClef')}>
                <Seg value={r.clefMode} onChange={(v) => readingStore.set({ clefMode: v })}
                  options={[['treble', t('clefTreble')], ['bass', t('clefBass')], ['both', t('clefBoth')]]} />
              </Row>
              <Row label={t('readingLedger')}>
                <Seg value={r.ledger} onChange={(v) => readingStore.set({ ledger: v })} options={[[0, '0'], [1, '1'], [2, '2'], [3, '3']]} />
              </Row>
              <Row label={t('readingAccidentals')}>
                <Switch checked={r.accidentals} onChange={(v) => readingStore.set({ accidentals: v })} />
              </Row>
              <Row label={t('readingAnyOctave')} help={t('readingAnyOctaveHelp')}>
                <Switch checked={r.anyOctave} onChange={(v) => readingStore.set({ anyOctave: v })} />
              </Row>
            </div>
            <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
              <button className="btn primary" onClick={start}>▶ {done ? t('again') : t('readingStart')}</button>
            <PathNextButton label={t('next')} />
            </div>
            {weakest.length > 0 && (
              <p className="small">
                {t('readingWeakest')}:{' '}
                {weakest.map((c) => <span key={c.id} className="pill" style={{ marginRight: 6 }}>{label(c.note)} ({c.clef === 'treble' ? '𝄞' : '𝄢'})</span>)}
              </p>
            )}
            <p className="muted small">{t('readingHelp')}</p>
          </>
        )}

        {running && card && (
          <div className="reading-stage">
            <Staff clef={card.clef} note={card.note} state={state} ghost={state === 'bad' ? ghost : null} />
            <div className="reading-feedback">
              {state === 'ok' && <span style={{ color: 'var(--ok)' }}>✓ {label(card.note)}</span>}
              {state === 'bad' && ghost && (
                <span style={{ color: 'var(--bad)' }}>
                  {t('readingYouPlayed')} {label(ghost)}
                  {misses >= 2 && <> · {t('readingItIs')} <b>{label(card.note)}</b></>}
                </span>
              )}
              {state === 'idle' && <span className="muted">{t('readingPrompt')}</span>}
            </div>
          </div>
        )}
      </div>
      <div className="free-stage" style={{ display: 'flex' }}>
        <Stage range={range} naming={s.naming} labels={false} keyboardFraction={1} />
      </div>
    </div>
  );
}

