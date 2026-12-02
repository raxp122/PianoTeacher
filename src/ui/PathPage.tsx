import { useState } from 'react';
import { useT } from '../i18n';
import { CURRICULUM, type Lesson, type Step } from '../path/curriculum';
import { lessonDone, nextLesson, pathProgress } from '../path/progress';
import { builtinSongs } from '../songs/library';
import { parseTechId, techTitle } from '../songs/technique';
import { practicePrefs } from '../state/practice';
import { settings } from '../state/settings';
import { readingStore } from './ReadingTrainer';
import { theoryStore } from './TheoryTrainer';
import { keysStore } from './KeysPage';
import { rhythmPrefs } from './RhythmTrainer';
import { openNewSight, sightPrefs } from './SightPage';

/** Open the activity of a step with its settings already applied. */
function launch(step: Step, go: (r: string) => void) {
  if (step.kind === 'song') {
    const cur = practicePrefs.get();
    practicePrefs.set({
      hands: step.hands,
      mode: step.mode,
      autoTempo: false,
      pedalCheck: step.pedal !== undefined,
      speed: step.minSpeed ? Math.max(step.minSpeed, cur.speed) : cur.speed,
    });
    go(`play/${encodeURIComponent(step.songId)}`);
  } else if (step.kind === 'reading') {
    readingStore.set({ clefMode: step.clefMode, ledger: step.ledger, accidentals: step.accidentals, anyOctave: step.anyOctave });
    go('exercises/reading');
  } else if (step.kind === 'keys') {
    keysStore.set({ tab: 'quiz', all: step.all, minor: step.minor });
    go('exercises/keys');
  } else if (step.kind === 'rhythm') {
    rhythmPrefs.set({ level: step.level });
    go('exercises/rhythm');
  } else if (step.kind === 'sight') {
    sightPrefs.set({ level: step.level, hands: step.hands });
    openNewSight(go, { ...sightPrefs.get(), level: step.level, hands: step.hands });
    practicePrefs.set({ mode: step.mode });
  } else {
    const cur = theoryStore.get();
    theoryStore.set({ [step.what]: { ...cur[step.what], mode: step.mode, all: step.all, ...(step.what === 'chords' ? { inversions: step.inversions } : {}) } } as never);
    go(step.mode === 'ear' ? `exercises/ear-${step.what}` : `exercises/${step.what}`);
  }
}

export function PathPage({ go }: { go: (r: string) => void }) {
  const t = useT();
  const { lang, naming } = settings.use();
  const { done } = pathProgress.use();
  const next = nextLesson(done);
  const [openId, setOpenId] = useState<string | null>(next?.id ?? null);
  const total = CURRICULUM.reduce((a, u) => a + u.lessons.length, 0);
  const completed = CURRICULUM.reduce((a, u) => a + u.lessons.filter((l) => lessonDone(l, done)).length, 0);

  const songTitle = (id: string) => {
    const tp = parseTechId(id);
    if (tp) return techTitle(tp, lang, naming);
    const s = builtinSongs().find((x) => x.id === id);
    const p = (s?.title ?? id).split(' / ');
    return p.length === 2 ? (lang === 'it' ? p[0] : p[1]) : p[0];
  };
  const handName = (h: string) => (h === 'both' ? t('handBoth') : h === 'L' ? t('handLeft') : t('handRight'));
  const describe = (s: Step) => {
    const pct = `≥ ${Math.round(s.minAcc * 100)}%`;
    if (s.kind === 'song') {
      return `${songTitle(s.songId)} · ${handName(s.hands)} · ${s.mode === 'wait' ? t('modeWait') : t('modeRhythm')}${s.minSpeed ? ` · ${t('speed')} ≥ ${Math.round(s.minSpeed * 100)}%` : ''}${s.pedal !== undefined ? ` · ${t('pedal')}` : ''} · ${pct}`;
    }
    if (s.kind === 'reading') {
      const clef = s.clefMode === 'treble' ? t('clefTreble') : s.clefMode === 'bass' ? t('clefBass') : t('clefBoth');
      return `${t('readingTitle')} · ${clef} · ${t('readingLedger').toLowerCase()} ${s.ledger}${s.anyOctave ? ` · ${t('readingAnyOctave').toLowerCase()}` : ''} · ${pct}`;
    }
    if (s.kind === 'keys') return `${t('exKeys')} · ${t('keysQuiz')}${s.minor ? ` · ${t('keysAlsoMinor').toLowerCase()}` : ''} · ${pct}`;
    if (s.kind === 'rhythm') return `${t('exRhythm')} · ${t('exLevel').toLowerCase()} ${s.level} · ${pct}`;
    if (s.kind === 'sight') return `${t('exSight')} · ${t('exLevel').toLowerCase()} ${s.level} · ${s.hands === 'B' ? t('handBoth') : s.hands === 'L' ? t('handLeft') : t('handRight')} · ${s.mode === 'wait' ? t('modeWait') : t('modeRhythm')} · ${pct}`;
    const what = s.what === 'intervals' ? t('exIntervals') : t('exChords');
    const mode = s.mode === 'recognize' ? t('modeRecognize') : s.mode === 'play' ? t('modePlay') : t('modeEar');
    return `${what} · ${mode}${s.all ? ` · ${t('levelAll')}` : ''}${s.inversions ? ` · ${t('exInversions')}` : ''} · ${pct}`;
  };

  const lessonCard = (l: Lesson, n: number) => {
    const isDone = lessonDone(l, done);
    const steps = l.steps.filter((s) => done[s.id]).length;
    const isNext = next?.id === l.id;
    const open = openId === l.id;
    return (
      <div key={l.id} className={`lesson ${isNext ? 'next' : ''}`}>
        <button className="lesson-head" onClick={() => setOpenId(open ? null : l.id)} aria-expanded={open}>
          <span className={`lesson-num ${isDone ? 'done' : ''}`}>{isDone ? '✓' : n}</span>
          <span className="lesson-title">{l.title[lang]}</span>
          {isNext && <span className="badge accent">{t('pathNext')}</span>}
          <span className="spacer" />
          <span className="muted small">{steps}/{l.steps.length}</span>
        </button>
        {open && (
          <div className="lesson-body">
            <p>{l.text[lang]}</p>
            {l.steps.map((s) => (
              <div key={s.id} className="step-row">
                <span className={`step-check ${done[s.id] ? 'done' : ''}`}>{done[s.id] ? '✓' : ''}</span>
                <span className="step-text">{describe(s)}</span>
                <button className={`btn small ${done[s.id] ? '' : 'primary'}`} onClick={() => launch(s, go)}>{done[s.id] ? t('again') : t('pathStart')}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  let n = 0;
  return (
    <div className="container">
      <h1>{t('pathTitle')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('pathSub')}</p>
      <div className="path-progress"><div style={{ width: `${(completed / total) * 100}%` }} /></div>
      <p className="muted small">{completed} / {total} {t('pathLessons')}</p>
      {CURRICULUM.map((u) => (
        <div key={u.id}>
          <h2>{u.title[lang]}</h2>
          {u.lessons.map((l) => lessonCard(l, ++n))}
        </div>
      ))}
    </div>
  );
}
