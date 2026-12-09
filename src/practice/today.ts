/** "Today's practice": a short session built from what you are working on. */

export type TodayItem =
  | { kind: 'warmup'; songId: string; minutes: number }
  | { kind: 'review'; cardId: string; songId: string; label: string; minutes: number }
  | { kind: 'song'; songId: string; label: string; minutes: number }
  | { kind: 'path'; stepId: string; minutes: number }
  | { kind: 'ear'; minutes: number }
  | { kind: 'sight'; minutes: number };

export interface TodayInput {
  minutes: number;
  /** Tech-song id of the warm-up scale (in the key of the current song). */
  warmupId: string;
  review: { cardId: string; songId: string; label: string }[];
  song: { id: string; label: string } | null;
  /** Next guided-path step to do, used when there's no song in progress. */
  pathStepId: string | null;
}

export function planToday(i: TodayInput): TodayItem[] {
  const m = i.minutes;
  const items: TodayItem[] = [{ kind: 'warmup', songId: i.warmupId, minutes: 2 }];
  const maxReview = m <= 10 ? 1 : m <= 20 ? 3 : 4;
  for (const r of i.review.slice(0, maxReview)) items.push({ kind: 'review', ...r, minutes: 2 });
  const extras: TodayItem[] = [];
  if (m >= 20) extras.push({ kind: 'ear', minutes: 3 });
  // Sight-reading as an extra only when it isn't already the main activity.
  if (m >= 30 && (i.song || i.pathStepId)) extras.push({ kind: 'sight', minutes: 4 });
  const used = items.reduce((a, x) => a + x.minutes, 0) + extras.reduce((a, x) => a + x.minutes, 0);
  const rest = Math.max(4, m - used);
  if (i.song) items.push({ kind: 'song', songId: i.song.id, label: i.song.label, minutes: rest });
  else if (i.pathStepId) items.push({ kind: 'path', stepId: i.pathStepId, minutes: rest });
  else items.push({ kind: 'sight', minutes: rest });
  return [...items, ...extras];
}
