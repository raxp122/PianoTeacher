import { createStore } from './store';
import { bestStreak, goalMet, type DayLog } from './activity';
import type { SongStat } from './practice';

/**
 * Milestones: a few honest steps worth celebrating (no points, no inflation).
 * Most are computed from data the app already keeps; the few events it didn't
 * record (two-handed songs, reviews) are counted here.
 */
export const feats = createStore('pt.feats', {
  /** Songs finished with both hands at ≥ 80%. */
  bothHands: [] as string[],
  /** Review sessions completed. */
  reviews: 0,
  /** Milestone tiers already announced. */
  seen: [] as string[],
  /** Seen list initialised (existing progress is not announced all at once). */
  init: false,
});

export function noteTwoHands(songId: string) {
  const b = feats.get().bothHands;
  if (!b.includes(songId)) feats.set({ bothHands: [...b, songId] });
}

export function noteReviewDone() {
  feats.set({ reviews: feats.get().reviews + 1 });
}

export type Family =
  | 'songs' | 'twoHands' | 'threeStars' | 'streak' | 'goalDays' | 'hours' | 'notes' | 'reviews' | 'learned';

export const FAMILIES: { id: Family; icon: string; tiers: number[] }[] = [
  { id: 'songs', icon: '🎵', tiers: [1, 5, 20, 50] },
  { id: 'twoHands', icon: '🙌', tiers: [1, 5, 20] },
  { id: 'threeStars', icon: '⭐', tiers: [1, 5, 20] },
  { id: 'learned', icon: '📗', tiers: [1, 5, 15] },
  { id: 'streak', icon: '🔥', tiers: [3, 7, 30, 100] },
  { id: 'goalDays', icon: '🎯', tiers: [1, 7, 30, 100] },
  { id: 'hours', icon: '⏱️', tiers: [1, 10, 50, 100] },
  { id: 'notes', icon: '🎹', tiers: [1000, 10000, 100000, 1000000] },
  { id: 'reviews', icon: '🔁', tiers: [10, 50, 200] },
];

export interface MilestoneInput {
  days: Record<string, DayLog>;
  songStats: Record<string, SongStat>;
  /** Ids that are real songs (not generated exercises). */
  isSong: (id: string) => boolean;
  bothHands: string[];
  reviews: number;
  /** Songs on the "learned" shelf, or null while the library is loading. */
  learned: number | null;
  goalMinutes: number;
}

export interface FamilyProgress {
  id: Family;
  icon: string;
  value: number;
  /** Highest tier reached (0 = none yet). */
  reached: number;
  /** Next tier to aim for, or null when all are done. */
  next: number | null;
  tiers: number[];
}

export function familyValues(x: MilestoneInput): Record<Family, number | null> {
  const songs = Object.entries(x.songStats).filter(([id]) => x.isSong(id));
  const days = Object.values(x.days);
  return {
    songs: songs.filter(([, s]) => s.bestAccuracy >= 0.7).length,
    twoHands: x.bothHands.filter(x.isSong).length,
    threeStars: songs.filter(([, s]) => s.bestAccuracy >= 0.95).length,
    learned: x.learned,
    streak: bestStreak(x.days),
    goalDays: days.filter((d) => goalMet(d, x.goalMinutes)).length,
    hours: Math.floor(days.reduce((a, d) => a + d.sec, 0) / 3600),
    notes: days.reduce((a, d) => a + d.notes, 0),
    reviews: x.reviews,
  };
}

export function milestoneProgress(x: MilestoneInput): FamilyProgress[] {
  const v = familyValues(x);
  return FAMILIES.map((f) => {
    const value = v[f.id] ?? 0;
    const done = f.tiers.filter((t) => value >= t);
    return { id: f.id, icon: f.icon, tiers: f.tiers, value, reached: done.length ? done[done.length - 1] : 0, next: f.tiers.find((t) => value < t) ?? null };
  });
}

/** Tier ids ("streak:7") reached; families whose value is unknown yet are left out. */
export function reachedTiers(x: MilestoneInput): string[] {
  const v = familyValues(x);
  const out: string[] = [];
  for (const f of FAMILIES) {
    const value = v[f.id];
    if (value == null) continue;
    for (const t of f.tiers) if (value >= t) out.push(`${f.id}:${t}`);
  }
  return out;
}
