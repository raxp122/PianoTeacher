import { describe, expect, it } from 'vitest';
import { generateBars, onsets, scoreTaps } from '../rhythm';

describe('rhythm reading', () => {
  it('generates full 4/4 bars at every level', () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let level = 1; level <= 4; level++) {
      for (let i = 0; i < 50; i++) {
        const bars = generateBars(level, 2, rnd);
        expect(bars).toHaveLength(2);
        for (const bar of bars) {
          expect(bar.reduce((a, t) => a + t.beats, 0)).toBe(4);
          expect(bar.some((t) => !t.rest)).toBe(true);
          if (level === 1) expect(bar.every((t) => t.beats >= 1)).toBe(true);
        }
      }
    }
  });

  it('computes onsets skipping rests', () => {
    const bars = [[{ beats: 1, rest: false }, { beats: 1, rest: true }, { beats: 0.5, rest: false }, { beats: 0.5, rest: false }, { beats: 1, rest: false }]];
    expect(onsets(bars)).toEqual([0, 2, 2.5, 3]);
  });

  it('scores taps with early/late offsets, misses and extras', () => {
    // 60 bpm: onsets at 0, 1, 2, 3 s
    const s = scoreTaps([0, 1, 2, 3], [0.02, 0.95, 2.5, 3.1], 60);
    expect(s.offsets).toEqual([20, -50, null, 100]);
    expect(s.extra).toBe(1); // the tap at 2.5 s
    expect(s.hits).toBe(3);
    expect(s.accuracy).toBeCloseTo(3 / 5);
  });
});
