import { describe, expect, it } from 'vitest';
import { addPassages, dueCards, finishReview, passagesFrom, startOfDay } from '../review';

const NOW = new Date(2026, 11, 9, 15, 0).getTime();
const DAY = 86400000;

describe('review of difficult passages', () => {
  it('groups bars with errors into passages of up to 2 bars, worst first', () => {
    expect(passagesFrom({ 3: 2, 4: 3, 5: 2, 9: 1, 12: 5 })).toEqual([
      { start: 3, end: 5, errors: 5 }, { start: 5, end: 6, errors: 2 }, { start: 12, end: 13, errors: 5 },
    ]);
    expect(passagesFrom({ 1: 1 })).toEqual([]);
    expect(passagesFrom({ 1: 2, 4: 3, 7: 4, 10: 5 }, 2, 2).map((p) => p.start)).toEqual([7, 10]);
  });

  it('adds cards due now and resets overlapping ones', () => {
    let cards = addPassages({}, 's', 'Song', 'both', [{ start: 3, end: 5 }], NOW);
    expect(Object.keys(cards)).toEqual(['s#both#3']);
    expect(dueCards(cards, NOW)).toHaveLength(1);
    cards = finishReview(cards, 's#both#3', false, NOW).cards;
    expect(cards['s#both#3'].box).toBe(2);
    expect(dueCards(cards, NOW)).toHaveLength(0);
    cards = addPassages(cards, 's', 'Song', 'both', [{ start: 4, end: 5 }], NOW + DAY);
    expect(Object.keys(cards)).toHaveLength(1);
    expect(cards['s#both#3'].box).toBe(1);
    // Different hands = different card.
    cards = addPassages(cards, 's', 'Song', 'R', [{ start: 4, end: 5 }], NOW);
    expect(Object.keys(cards)).toHaveLength(2);
  });

  it('spaces reviews out and retires learned passages', () => {
    let cards = addPassages({}, 's', 'Song', 'both', [{ start: 0, end: 1 }], NOW);
    const days: number[] = [];
    let learned = false;
    for (let i = 0; i < 6 && !learned; i++) {
      const r = finishReview(cards, 's#both#0', false, NOW);
      cards = r.cards; learned = r.learned;
      if (!learned) days.push(r.days);
    }
    expect(days).toEqual([1, 3, 7, 14, 30]);
    expect(learned).toBe(true);
    expect(cards).toEqual({});
  });

  it('a slip sends the passage back to tomorrow', () => {
    let cards = addPassages({}, 's', 'Song', 'both', [{ start: 0, end: 1 }], NOW);
    cards = finishReview(cards, 's#both#0', false, NOW).cards;
    cards = finishReview(cards, 's#both#0', false, NOW).cards;
    const r = finishReview(cards, 's#both#0', true, NOW);
    expect(r.cards['s#both#0'].box).toBe(1);
    expect(r.cards['s#both#0'].due).toBe(startOfDay(NOW) + DAY);
  });
});
