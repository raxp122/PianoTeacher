import { inputBus } from '../input/bus';
import { createStore } from './store';
import { todayPrefs } from './goal';

/** Per-day practice log: seconds of active playing and notes played. */
export interface DayLog { sec: number; notes: number; /** Daily goal (minutes) in force that day. */ goal?: number }

export const activity = createStore('pt.activity', { days: {} as Record<string, DayLog> });

const GAP_MS = 30_000; // pauses longer than this don't count as practice
export const MIN_DAY_SEC = 60; // a day counts for the streak from 1 minute

export function dayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

/** Consecutive days with practice, ending today (or yesterday if not yet today). */
export function streak(days: Record<string, DayLog>, today = dayKey()): number {
  const ok = (k: string) => (days[k]?.sec ?? 0) >= MIN_DAY_SEC;
  let k = ok(today) ? today : addDays(today, -1);
  let n = 0;
  while (ok(k)) { n++; k = addDays(k, -1); }
  return n;
}

export function bestStreak(days: Record<string, DayLog>): number {
  const keys = Object.keys(days).filter((k) => days[k].sec >= MIN_DAY_SEC).sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

/** Goal minutes for a day (the one recorded that day, else the current one). */
export function dayGoal(d: DayLog | undefined, current: number): number {
  return d?.goal ?? current;
}

export function goalMet(d: DayLog | undefined, current: number): boolean {
  return !!d && d.sec >= dayGoal(d, current) * 60;
}

/** Monday..Sunday of the week containing `key`. */
export function weekOf(key: string): string[] {
  const [y, m, d] = key.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // 0 = Monday
  return Array.from({ length: 7 }, (_, i) => addDays(key, i - dow));
}

/** Stars for a song from its best accuracy. */
export function stars(bestAccuracy: number): number {
  return bestAccuracy >= 0.95 ? 3 : bestAccuracy >= 0.85 ? 2 : bestAccuracy >= 0.7 ? 1 : 0;
}

/** Count practice time from played notes (any source but the on-screen keys' accidental taps count too). */
export function startActivityTracker(): () => void {
  let last = 0;
  let pending = { sec: 0, notes: 0 };
  const flush = () => {
    if (!pending.notes && !pending.sec) return;
    const k = dayKey();
    const days = activity.get().days;
    const cur = days[k] ?? { sec: 0, notes: 0 };
    activity.set({ days: { ...days, [k]: { sec: Math.round(cur.sec + pending.sec), notes: cur.notes + pending.notes, goal: todayPrefs.get().minutes } } });
    pending = { sec: 0, notes: 0 };
  };
  const off = inputBus.subscribe((e) => {
    if (e.type !== 'noteon') return;
    const now = performance.now();
    if (last && now - last < GAP_MS) pending.sec += (now - last) / 1000;
    last = now;
    pending.notes++;
  });
  const id = window.setInterval(flush, 10_000);
  const onHide = () => flush();
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    flush();
    off();
    clearInterval(id);
    window.removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onHide);
  };
}
