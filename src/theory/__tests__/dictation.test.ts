import { describe, expect, it } from 'vitest';
import { DICT_LEVELS, degreePitch, dictationScore, makeDictation, sameNote, tonicChord } from '../dictation';

function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

describe('melodic dictation', () => {
  it('maps scale degrees to pitches', () => {
    expect(degreePitch(60, 0, false)).toBe(60);
    expect(degreePitch(60, 4, false)).toBe(67);
    expect(degreePitch(60, 7, false)).toBe(72);
    expect(degreePitch(60, -1, false)).toBe(59);
    expect(degreePitch(57, 6, true)).toBe(68); // G# in A harmonic minor
  });

  it('builds melodies with the level length, steps and range', () => {
    const rnd = seeded(7);
    for (let level = 1; level <= DICT_LEVELS.length; level++) {
      const L = DICT_LEVELS[level - 1];
      for (let i = 0; i < 200; i++) {
        const d = makeDictation(level, rnd);
        expect(d.pitches).toHaveLength(L.len);
        for (let j = 1; j < d.pitches.length; j++) {
          expect(d.pitches[j]).not.toBe(d.pitches[j - 1]);
          expect(Math.abs(d.pitches[j] - d.pitches[j - 1])).toBeLessThanOrEqual(L.maxStep === 7 ? 12 : L.maxStep * 2 + 1);
        }
        expect(Math.min(...d.pitches)).toBeGreaterThanOrEqual(48);
        expect(Math.max(...d.pitches)).toBeLessThanOrEqual(84);
      }
    }
  });

  it('level 2 is stepwise in C from the tonic', () => {
    const rnd = seeded(3);
    for (let i = 0; i < 50; i++) {
      const d = makeDictation(2, rnd);
      expect(d.tonic).toBe(60);
      expect(d.pitches[0]).toBe(60);
      d.pitches.forEach((p) => expect([60, 62, 64, 65, 67]).toContain(p));
    }
  });

  it('longer melodies end at home', () => {
    const rnd = seeded(11);
    let home = 0;
    for (let i = 0; i < 100; i++) {
      const d = makeDictation(3, rnd);
      if ((d.pitches[d.pitches.length - 1] - d.tonic) % 12 === 0) home++;
    }
    expect(home).toBeGreaterThan(70);
  });

  it('checks notes and scores', () => {
    expect(tonicChord({ tonic: 57, minor: true })).toEqual([57, 60, 64]);
    expect(sameNote(72, 60, false)).toBe(true);
    expect(sameNote(48, 60, false)).toBe(true);
    expect(sameNote(72, 60, true)).toBe(false);
    expect(dictationScore(1, false)).toBe(1);
    expect(dictationScore(3, false)).toBe(0.3);
    expect(dictationScore(1, true)).toBe(0);
  });
});
