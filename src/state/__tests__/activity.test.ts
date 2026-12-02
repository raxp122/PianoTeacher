import { describe, expect, it } from 'vitest';
import { addDays, bestStreak, stars, streak } from '../activity';

describe('activity', () => {
  const d = (sec: number) => ({ sec, notes: 10 });
  it('counts streaks', () => {
    const days = { '2026-11-28': d(300), '2026-11-29': d(120), '2026-11-30': d(30), '2026-12-01': d(90), '2026-12-02': d(600) };
    expect(streak(days, '2026-12-02')).toBe(2); // 30 s on Nov 30 breaks it
    expect(streak(days, '2026-12-03')).toBe(2); // not yet played today: still alive
    expect(streak(days, '2026-12-04')).toBe(0);
    expect(bestStreak(days)).toBe(2);
  });
  it('handles month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('gives stars by accuracy', () => {
    expect([0.5, 0.7, 0.85, 0.95, 1].map(stars)).toEqual([0, 1, 2, 3, 3]);
  });
});
