/**
 * Spaced repetition of difficult passages (Leitner boxes).
 * A passage is 1–2 bars of a song where you made mistakes; it comes back for
 * review after 1, 3, 7, 14, 30 days while you keep playing it cleanly.
 */

export interface ReviewCard {
  id: string;
  songId: string;
  title: string;
  /** First bar (0-based) and end bar (exclusive). */
  start: number;
  end: number;
  hands: 'both' | 'L' | 'R';
  /** 1..6; a clean review in box 6 means learned: it leaves the review. */
  box: number;
  /** When it's next due (ms). */
  due: number;
  added: number;
}

export const REVIEW_DAYS = [0, 1, 3, 7, 14, 30];
/** Clean passes (≥ CLEAN_ACC) needed in one review. */
export const REVIEW_PASSES = 3;
export const CLEAN_ACC = 0.9;
/** A pass below this counts as a slip: the passage goes back to box 1. */
export const SLIP_ACC = 0.7;
const DAY = 86400000;

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Difficult passages from a run's errors per bar: bars with ≥ minErrors, grouped by 2, worst first. */
export function passagesFrom(errorsByBar: Record<number, number>, minErrors = 2, max = 3): { start: number; end: number; errors: number }[] {
  const bars = Object.entries(errorsByBar).map(([b, n]) => [Number(b), n] as const).filter(([, n]) => n >= minErrors).sort((a, b) => a[0] - b[0]);
  const out: { start: number; end: number; errors: number }[] = [];
  for (const [b, n] of bars) {
    const last = out[out.length - 1];
    if (last && b === last.end && last.end - last.start < 2) { last.end = b + 1; last.errors += n; } else out.push({ start: b, end: b + 1, errors: n });
  }
  return out.sort((a, b) => b.errors - a.errors).slice(0, max).sort((a, b) => a.start - b.start);
}

const overlaps = (c: ReviewCard, start: number, end: number) => c.start < end && start < c.end;

/** Add passages to the review (an overlapping one already there goes back to box 1, due today). */
export function addPassages(
  cards: Record<string, ReviewCard>, songId: string, title: string, hands: ReviewCard['hands'],
  passages: { start: number; end: number }[], now: number,
): Record<string, ReviewCard> {
  const next = { ...cards };
  for (const p of passages) {
    const old = Object.values(next).find((c) => c.songId === songId && c.hands === hands && overlaps(c, p.start, p.end));
    if (old) { next[old.id] = { ...old, box: 1, due: Math.min(old.due, now) }; continue; }
    const id = `${songId}#${hands}#${p.start}`;
    next[id] = { id, songId, title, start: p.start, end: p.end, hands, box: 1, due: now, added: now };
  }
  return next;
}

/** Result of a finished review: promoted (or learned and removed) if no slips, else back to box 1 for tomorrow. */
export function finishReview(cards: Record<string, ReviewCard>, id: string, slipped: boolean, now: number): { cards: Record<string, ReviewCard>; days: number; learned: boolean } {
  const c = cards[id];
  if (!c) return { cards, days: 0, learned: false };
  const next = { ...cards };
  if (slipped) {
    next[id] = { ...c, box: 1, due: startOfDay(now) + DAY };
    return { cards: next, days: 1, learned: false };
  }
  if (c.box >= REVIEW_DAYS.length) {
    delete next[id];
    return { cards: next, days: 0, learned: true };
  }
  const days = REVIEW_DAYS[c.box];
  next[id] = { ...c, box: c.box + 1, due: startOfDay(now) + days * DAY };
  return { cards: next, days, learned: false };
}

/** Passages due by the end of today, oldest first. */
export function dueCards(cards: Record<string, ReviewCard>, now: number): ReviewCard[] {
  const end = startOfDay(now) + DAY;
  return Object.values(cards).filter((c) => c.due < end).sort((a, b) => a.due - b.due || a.start - b.start);
}
