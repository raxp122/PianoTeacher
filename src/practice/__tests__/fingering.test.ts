import { describe, expect, it } from 'vitest';
import { fingerHand } from '../fingering';

const seq = (pitches: (number | number[])[]) =>
  pitches.flatMap((p, i) => (Array.isArray(p) ? p : [p]).map((q) => ({ pitch: q, time: i * 0.5 })));

describe('automatic fingering', () => {
  it('five-finger position', () => {
    expect(fingerHand(seq([60, 62, 64, 65, 67, 65, 64, 62, 60]), 'R')).toEqual([1, 2, 3, 4, 5, 4, 3, 2, 1]);
    expect(fingerHand(seq([48, 50, 52, 53, 55]), 'L')).toEqual([5, 4, 3, 2, 1]);
  });
  it('C major scale, right hand up and down', () => {
    const up = [60, 62, 64, 65, 67, 69, 71, 72];
    expect(fingerHand(seq([...up, ...up.slice(0, -1).reverse()]), 'R')).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1]);
  });
  it('C major scale, left hand up', () => {
    expect(fingerHand(seq([48, 50, 52, 53, 55, 57, 59, 60]), 'L')).toEqual([5, 4, 3, 2, 1, 3, 2, 1]);
  });
  it('triads', () => {
    expect(fingerHand(seq([[60, 64, 67]]), 'R')).toEqual([1, 3, 5]);
    expect(fingerHand(seq([[48, 52, 55]]), 'L')).toEqual([5, 3, 1]);
  });
  it('left-hand fifths moving around use 5-1', () => {
    const f = fingerHand(seq([[48, 55], [43, 50], [48, 55]]), 'L');
    expect([f[0], f[1]]).toEqual([5, 1]);
    expect([f[4], f[5]]).toEqual([5, 1]);
  });
  it('repeated notes keep the finger', () => {
    const f = fingerHand(seq([64, 64, 65, 67, 67]), 'R');
    expect(f[0]).toBe(f[1]);
    expect(f[3]).toBe(f[4]);
  });
});

describe('leaps', () => {
  it('LH bass + chord above: bass with 5, chord ending on the thumb', () => {
    // G2 | B3 D4 F#4 | D2 | A3 C#4 F#4 (waltz accompaniment)
    const notes = [
      { pitch: 43, time: 0 }, { pitch: 59, time: 1 }, { pitch: 62, time: 1 }, { pitch: 66, time: 1 },
      { pitch: 38, time: 3 }, { pitch: 57, time: 4 }, { pitch: 61, time: 4 }, { pitch: 66, time: 4 },
    ];
    const f = fingerHand(notes, 'L');
    expect(f[0]).toBe(5);
    expect(f[4]).toBe(5);
    expect(f[3]).toBe(1);
    expect(f[7]).toBe(1);
    expect(f[1]).toBeGreaterThanOrEqual(4);
  });

  it('RH mirrored: chord below then high note leap lands on the little finger side', () => {
    const notes = [{ pitch: 60, time: 0 }, { pitch: 64, time: 0 }, { pitch: 67, time: 0 }, { pitch: 84, time: 1 }];
    const f = fingerHand(notes, 'R');
    expect(f[3]).toBeGreaterThanOrEqual(4);
  });
});
