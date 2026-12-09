import { dictationStore } from './DictationTrainer';
import { useSyncExternalStore } from 'react';
import { allSteps, stepReps, type Step } from '../path/curriculum';
import { pathProgress } from '../path/progress';
import { practicePrefs } from '../state/practice';
import { keysStore } from './KeysPage';
import { readingStore } from './ReadingTrainer';
import { rhythmPrefs } from './RhythmTrainer';
import { openNewSight, sightPrefs } from './SightPage';
import { theoryStore } from './TheoryTrainer';

/*
 * "Path flow": when an activity is opened from the guided path we remember
 * which step it was, so the activity can offer a *Next* button that opens the
 * following step. Leaving through the main navigation ends the flow.
 */
const KEY = 'pt.pathStep';
const listeners = new Set<() => void>();
let current: string | null = (() => { try { return sessionStorage.getItem(KEY); } catch { return null; } })();

function setCurrent(id: string | null) {
  current = id;
  try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}

export const endPathFlow = () => setCurrent(null);

/** The step being practised from the path, if any. */
export function currentPathStep(): Step | null {
  return current ? allSteps().find((s) => s.id === current) ?? null : null;
}

/**
 * The next step to do, but only once the current one is done: the path
 * doesn't move on until the goal is reached (as many times as required).
 */
export function nextPathStep(): Step | null {
  const cur = currentPathStep();
  if (!cur) return null;
  const done = pathProgress.get().done;
  if (!done[cur.id]) return null;
  return allSteps().find((s) => !done[s.id]) ?? null;
}

/** Current path step and its progress (re-renders when it changes). */
export function usePathCurrent(): { step: Step; count: number; reps: number; done: boolean } | null {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  const { done, count } = pathProgress.use();
  const step = currentPathStep();
  if (!step) return null;
  return { step, count: count?.[step.id] ?? 0, reps: stepReps(step), done: !!done[step.id] };
}

/** Next path step while the flow is active (re-renders when it changes). */
export function usePathNext(): Step | null {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  pathProgress.use();
  return nextPathStep();
}

/** Open the activity of a step with its settings already applied. */
export function launchStep(step: Step, go: (r: string) => void) {
  setCurrent(step.id);
  if (step.kind === 'song') {
    const cur = practicePrefs.get();
    practicePrefs.set({
      hands: step.hands,
      mode: step.mode,
      autoTempo: false,
      pedalCheck: step.pedal !== undefined,
      speed: step.minSpeed ? Math.max(step.minSpeed, step.speed ?? cur.speed) : step.speed ?? cur.speed,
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
  } else if (step.kind === 'dictation') {
    dictationStore.set({ level: step.level });
    go('exercises/dictation');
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


const goHash = (r: string) => { location.hash = `#/${r}`; };

/** "Next" button for exercise pages: shown only inside the guided path. */
export function PathNextButton({ label }: { label: string }) {
  const next = usePathNext();
  if (!next) return null;
  return <button className="btn" onClick={() => launchStep(next, goHash)}>{label} ▶</button>;
}
