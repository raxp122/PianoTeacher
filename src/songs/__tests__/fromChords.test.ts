import { describe, expect, it } from 'vitest';
import type { AudioAnalysis } from '../../audio/analyze';
import { barTimes, chordName, flatKey, songFromChords } from '../fromChords';

const beat = 0.5;
const a: AudioAnalysis = {
  duration: 16.4, bpm: 120, beatsPerBar: 4, downbeat: 1, key: { root: 0, minor: false },
  beats: Array.from({ length: 32 }, (_, i) => 0.4 + i * beat),
  chords: [
    { time: 0, end: 0.9, root: 0, quality: 'N' },
    { time: 0.9, end: 4.9, root: 0, quality: 'maj' },
    { time: 4.9, end: 8.9, root: 7, quality: 'maj' },
    { time: 8.9, end: 12.9, root: 9, quality: 'min' },
    { time: 12.9, end: 16.4, root: 5, quality: 'maj' },
  ],
};

describe('song from chords', () => {
  it('names chords in the key\'s spelling', () => {
    expect(chordName({ root: 9, quality: 'min' }, 'letter', false)).toBe('Am');
    expect(chordName({ root: 10, quality: 'maj' }, 'solfege', true)).toBe('Si♭');
    expect(chordName({ root: 1, quality: 'min' }, 'letter', false)).toBe('C♯m');
    expect(flatKey({ root: 5, minor: false })).toBe(true);
    expect(flatKey({ root: 2, minor: true })).toBe(true);
    expect(flatKey({ root: 7, minor: false })).toBe(false);
  });

  it('puts bars on the downbeats, with a pickup bar at 0', () => {
    const b = barTimes(a);
    expect(b[0]).toBe(0);
    expect(b[1]).toBeCloseTo(0.9);
    expect(b[2]).toBeCloseTo(2.9);
  });

  it('level 1 holds each chord: triad in the right hand, root in the left', () => {
    const s = songFromChords(a, 1, { id: 'x', title: 'x' });
    const at = (t: number, h: 'L' | 'R') => s.notes.filter((n) => n.hand === h && Math.abs(n.time - t) < 0.01).map((n) => n.pitch % 12).sort((x, y) => x - y);
    expect(at(0.9, 'R')).toEqual([0, 4, 7]);
    expect(at(0.9, 'L')).toEqual([0]);
    expect(at(8.9, 'R')).toEqual([0, 4, 9]);
    expect(at(8.9, 'L')).toEqual([9]);
    // Nothing before the music starts.
    expect(s.notes.some((n) => n.time < 0.85)).toBe(false);
    // Right hand stays in the middle of the keyboard, left lower.
    for (const n of s.notes) {
      if (n.hand === 'R') { expect(n.pitch).toBeGreaterThanOrEqual(55); expect(n.pitch).toBeLessThanOrEqual(79); }
      else expect(n.pitch).toBeLessThan(60);
    }
  });

  it('higher levels play more often', () => {
    const counts = [1, 2, 3, 4, 5].map((l) => songFromChords(a, l, { id: 'x', title: 'x' }).notes.length);
    for (let i = 1; i < 3; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    const l4 = new Set(songFromChords(a, 4, { id: "x", title: "x" }).notes.filter((n) => n.hand === "L").map((n) => n.time.toFixed(2)));
    expect(l4.size).toBeGreaterThan(25);
    // Level 5: the right hand moves in eighths (two onsets per beat).
    const r5 = new Set(songFromChords(a, 5, { id: 'x', title: 'x' }).notes.filter((n) => n.hand === 'R').map((n) => n.time.toFixed(2)));
    expect(r5.size).toBeGreaterThan(50);
    expect(songFromChords(a, 4, { id: 'x', title: 'x' }).pedal.length).toBeGreaterThan(0);
    expect(songFromChords(a, 2, { id: 'x', title: 'x' }).pedal.length).toBe(0);
  });

  it('moves the right hand as little as possible between chords', () => {
    const s = songFromChords(a, 1, { id: 'x', title: 'x' });
    const chord = (t: number) => s.notes.filter((n) => n.hand === 'R' && Math.abs(n.time - t) < 0.01).map((n) => n.pitch);
    const c = chord(0.9);
    const g = chord(4.9);
    const centre = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
    expect(Math.abs(centre(c) - centre(g))).toBeLessThanOrEqual(3);
  });
});
