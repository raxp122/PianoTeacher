import { createStore } from '../state/store';
import { allSteps, CURRICULUM, satisfies, type Lesson } from './curriculum';
import { onDone } from './events';

export const pathProgress = createStore('pt.path', { done: {} as Record<string, { at: number; accuracy: number }> });

// Tick every step the completed activity satisfies (wherever it was started).
onDone((e) => {
  const done = { ...pathProgress.get().done };
  let changed = false;
  for (const s of allSteps()) {
    if (!done[s.id] && satisfies(s, e)) { done[s.id] = { at: Date.now(), accuracy: e.accuracy }; changed = true; }
  }
  if (changed) pathProgress.set({ done });
});

export function lessonDone(l: Lesson, done: Record<string, unknown>) {
  return l.steps.every((s) => done[s.id]);
}

/** First lesson not completed yet, in curriculum order. */
export function nextLesson(done: Record<string, unknown>): Lesson | null {
  for (const u of CURRICULUM) for (const l of u.lessons) if (!lessonDone(l, done)) return l;
  return null;
}
