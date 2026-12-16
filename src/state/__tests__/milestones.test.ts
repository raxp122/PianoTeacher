import { describe, expect, it } from 'vitest';
import { goalMet, weekOf } from '../activity';
import { milestoneProgress, reachedTiers, type MilestoneInput } from '../milestones';

const base: MilestoneInput = {
  days: {}, songStats: {}, isSong: (id) => !id.startsWith('tech'), bothHands: [], reviews: 0, learned: 0, goalMinutes: 20,
};
const stat = (a: number) => ({ plays: 1, bestAccuracy: a, bestSpeed: 1, lastPlayed: 0, practiceSec: 60 });

describe('milestones', () => {
  it('weeks run Monday to Sunday', () => {
    expect(weekOf('2026-12-16')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(weekOf('2026-12-20')[0]).toBe('2026-12-14');
  });

  it('a day meets the goal recorded that day', () => {
    expect(goalMet({ sec: 600, notes: 1, goal: 10 }, 30)).toBe(true);
    expect(goalMet({ sec: 600, notes: 1 }, 30)).toBe(false);
    expect(goalMet(undefined, 10)).toBe(false);
  });

  it('counts songs, ignoring exercises, and reports the next tier', () => {
    const x = { ...base, songStats: { a: stat(0.96), b: stat(0.75), c: stat(0.5), tech1: stat(1) } };
    const p = milestoneProgress(x);
    const songs = p.find((r) => r.id === 'songs')!;
    expect(songs.value).toBe(2);
    expect(songs.reached).toBe(1);
    expect(songs.next).toBe(5);
    expect(p.find((r) => r.id === 'threeStars')!.value).toBe(1);
  });

  it('lists reached tiers and skips unknown families', () => {
    const days = { '2026-12-14': { sec: 1300, notes: 600, goal: 20 }, '2026-12-15': { sec: 2400, notes: 500, goal: 20 }, '2026-12-16': { sec: 100, notes: 10 } };
    const r = reachedTiers({ ...base, days, learned: null, reviews: 12 });
    expect(r).toContain('streak:3');
    expect(r).toContain('goalDays:1');
    expect(r).toContain('notes:1000');
    expect(r).toContain('hours:1');
    expect(r).toContain('reviews:10');
    expect(r.some((id) => id.startsWith('learned'))).toBe(false);
  });
});
