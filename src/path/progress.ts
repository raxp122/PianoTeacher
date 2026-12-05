import { createStore } from '../state/store';
import { allSteps, CURRICULUM, satisfies, stepReps, type Lesson, type Step } from './curriculum';
import { onDone } from './events';

export const pathProgress = createStore('pt.path', {
  done: {} as Record<string, { at: number; accuracy: number }>,
  /** Successful runs so far for steps that need several. */
  count: {} as Record<string, number>,
});

/**
 * Count each successful run toward the steps it satisfies (wherever it was
 * started); a step is done after `reps` good runs. Only unlocked steps count:
 * the path goes forward one step at a time.
 */
onDone((e) => {
  const { done: d, count: c } = pathProgress.get();
  const done = { ...d };
  const count = { ...c };
  let changed = false;
  for (const s of allSteps()) {
    if (done[s.id] || !satisfies(s, e) || !stepUnlocked(s, done)) continue;
    count[s.id] = (count[s.id] ?? 0) + 1;
    if (count[s.id] >= stepReps(s)) done[s.id] = { at: Date.now(), accuracy: e.accuracy };
    changed = true;
  }
  if (changed) pathProgress.set({ done, count });
});

/** A step can be practised for the path once every step before it is done. */
export function stepUnlocked(step: Step, done: Record<string, unknown> = pathProgress.get().done): boolean {
  for (const s of allSteps()) {
    if (s.id === step.id) return true;
    if (!done[s.id]) return false;
  }
  return false;
}

export function lessonDone(l: Lesson, done: Record<string, unknown>) {
  return l.steps.every((s) => done[s.id]);
}

/** First lesson not completed yet, in curriculum order. */
export function nextLesson(done: Record<string, unknown>): Lesson | null {
  for (const u of CURRICULUM) for (const l of u.lessons) if (!lessonDone(l, done)) return l;
  return null;
}
