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

describe('arranging rules', () => {
  // 16 bars of C G Am F at 120 BPM: bars 0-7 quiet, 8-15 loud; band pushes on the "and" of each beat.
  const beats = Array.from({ length: 64 }, (_, i) => i * 0.5);
  const prog = [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj']] as const;
  const base: AudioAnalysis = {
    version: 2, duration: 32, bpm: 120, beatsPerBar: 4, downbeat: 0, key: { root: 0, minor: false }, beats,
    chords: Array.from({ length: 16 }, (_, b) => ({ time: b * 2, end: b * 2 + 2, root: prog[b % 4][0], quality: prog[b % 4][1] })),
    loud: beats.map((_, i) => (i < 32 ? 0.3 : 0.9)),
    groove: beats.map(() => [1, 0.1, 0.8, 0.1, 0.1, 0.1]),
    feel: 'straight',
  };
  const inBars = (s: ReturnType<typeof songFromChords>, b0: number, b1: number, h?: 'L' | 'R') => s.notes.filter((n) => n.time >= b0 * 2 && n.time < b1 * 2 && (!h || n.hand === h));

  it('plays sparser in quiet sections and louder in loud ones', () => {
    const s = songFromChords(base, 4, { id: 'x', title: 'x' });
    const quiet = inBars(s, 0, 8);
    const loud = inBars(s, 8, 16);
    expect(loud.length).toBeGreaterThan(quiet.length * 1.3);
    const vel = (ns: typeof quiet) => ns.reduce((a, n) => a + n.velocity, 0) / ns.length;
    expect(vel(loud)).toBeGreaterThan(vel(quiet) + 15);
  });

  it('takes the band\'s off-beat pushes', () => {
    const s = songFromChords(base, 4, { id: 'x', title: 'x' });
    const offs = inBars(s, 8, 16, 'R').filter((n) => Math.abs((n.time % 0.5) - 0.25) < 0.02);
    expect(offs.length).toBeGreaterThan(20);
    const none = songFromChords({ ...base, groove: beats.map(() => [1, 0, 0, 0, 0, 0]) }, 4, { id: 'x', title: 'x' });
    expect(inBars(none, 8, 16, 'R').filter((n) => Math.abs((n.time % 0.5) - 0.25) < 0.02).length).toBe(0);
  });

  it('breaks chords in triplets when the song has a triplet feel', () => {
    const s = songFromChords({ ...base, feel: 'triplet' }, 5, { id: 'x', title: 'x' });
    const r = inBars(s, 8, 9, 'R').map((n) => Math.round((n.time % 0.5) / (0.5 / 3)));
    expect(new Set(r)).toEqual(new Set([0, 1, 2]));
  });

  it('walks the bass into the next chord at the end of a phrase', () => {
    const s = songFromChords(base, 3, { id: 'x', title: 'x' });
    // Bar 3 (F) leads to bar 4 (C): the last beat of bar 3 is a step away from the next bass.
    const last = s.notes.filter((n) => n.hand === 'L' && Math.abs(n.time - 7.5) < 0.01);
    const nextBass = Math.min(...s.notes.filter((n) => n.hand === 'L' && Math.abs(n.time - 8) < 0.01).map((n) => n.pitch));
    expect(last.length).toBe(1);
    expect(Math.abs(last[0].pitch - nextBass)).toBeLessThanOrEqual(2);
  });

  it('plays the inversion the recording has in the bass', () => {
    const inv = { ...base, chords: base.chords.map((c, i) => (i === 0 ? { ...c, bass: 4 } : c)) };
    const s = songFromChords(inv, 1, { id: 'x', title: 'x' });
    expect(s.notes.find((n) => n.hand === 'L' && n.time === 0)!.pitch % 12).toBe(4);
    expect(chordName({ root: 0, quality: 'maj', bass: 4 }, 'letter', false)).toBe('C/E');
  });

  it('varies a phrase when it comes back', () => {
    const s = songFromChords(base, 2, { id: 'x', title: 'x' });
    const top = (b: number) => Math.max(...s.notes.filter((n) => n.hand === 'R' && Math.abs(n.time - b * 2) < 0.01).map((n) => n.pitch));
    expect(top(4)).not.toBe(top(0));
  });

  it('keeps the left hand low and the right hand in the middle', () => {
    for (const l of [1, 2, 3, 4, 5]) {
      const s = songFromChords(base, l, { id: 'x', title: 'x' });
      for (const n of s.notes) {
        if (n.hand === 'L') expect(n.pitch).toBeLessThanOrEqual(67);
        else { expect(n.pitch).toBeGreaterThanOrEqual(55); expect(n.pitch).toBeLessThanOrEqual(84); }
      }
    }
  });
});

describe('right hand colour', () => {
  const beats = Array.from({ length: 32 }, (_, i) => i * 0.5);
  const a: AudioAnalysis = {
    version: 2, duration: 16, bpm: 120, beatsPerBar: 4, downbeat: 0, key: { root: 0, minor: false }, beats,
    chords: [{ time: 0, end: 8, root: 0, quality: 'maj' }, { time: 8, end: 16, root: 9, quality: 'min' }],
    loud: beats.map(() => 0.6), groove: beats.map(() => [1, 0, 0, 0, 0, 0]), feel: 'straight',
  };
  const pcsAt = (s: ReturnType<typeof songFromChords>, t: number) =>
    [...new Set(s.notes.filter((n) => n.hand === 'R' && Math.abs(n.time - t) < 0.01).map((n) => n.pitch % 12))].sort((x, y) => x - y);

  it('a chord held for bars moves inside: sus4 that resolves, then add9', () => {
    const s = songFromChords(a, 2, { id: 'x', title: 'x' });
    expect(pcsAt(s, 0)).toEqual([0, 4, 7]); // C
    expect(pcsAt(s, 2)).toEqual([0, 5, 7]); // Csus4…
    expect(pcsAt(s, 3)).toEqual([0, 4, 7]); // …resolves to C
    expect(pcsAt(s, 4)).toEqual([2, 4, 7]); // Cadd9 (no root)
    // Minor: the ninth resolves to the root.
    expect(pcsAt(s, 10)).toEqual([0, 4, 11]); // Am with B (9) instead of A
    expect(pcsAt(s, 11)).toEqual([0, 4, 9]);
  });

  it('plays higher when the song gets louder', () => {
    const quiet = songFromChords({ ...a, loud: beats.map((_, i) => (i < 16 ? 0.2 : 0.95)) }, 2, { id: 'x', title: 'x' });
    const avg = (t0: number, t1: number) => { const r = quiet.notes.filter((n) => n.hand === 'R' && n.time >= t0 && n.time < t1); return r.reduce((x, n) => x + n.pitch, 0) / r.length; };
    expect(avg(8, 16)).toBeGreaterThan(avg(0, 8) + 2);
  });
});
