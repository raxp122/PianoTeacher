import { describe, expect, it } from 'vitest';
import { arrangeLevel, beatTimes, findMelody, quantizeMelody } from '../arrangeLevel';
import { buildSong } from '../notation';
import type { Song, SongNote } from '../types';

// 4 bars of 4/4 at 60 bpm (a beat = 1 s): C – F – G – C, melody on top of chords.
const piano = buildSong({
  id: 'p', title: 'p', level: 4, bpm: 60, time: [4, 4],
  R: ['E5/e F5 G5/q E5 C5 | A5/q. G5/e F5/q A5 | D5/s E5 F5 G5 D5/q B4 G4 | C5/w'],
  L: ['C3+E3+G3/w | F2+A3+C4/w | G2+B3+D4/w | C3+G3/w'],
});

const note = (pitch: number, time: number, duration: number, track: number, hand: 'L' | 'R' = 'R'): SongNote =>
  ({ pitch, time, duration, velocity: 80, hand, track });

/** A "band" file: strings pad (chords), bass, and a vocal line on its own track. */
function band(): Song {
  const notes: SongNote[] = [];
  const roots = [48, 53, 55, 48];
  roots.forEach((r, b) => {
    for (const iv of [0, 4, 7]) notes.push(note(r + 12 + iv, b * 4, 3.9, 0));
    for (let k = 0; k < 4; k++) notes.push(note(r - 12, b * 4 + k, 0.9, 1, 'L'));
  });
  [76, 77, 79, 76, 72, 74, 76, 77, 81, 79, 77, 76, 74, 72, 71, 72].forEach((p, i) => notes.push(note(p, i, 0.9, 2)));
  notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
  return { id: 'b', title: 'b', level: 5, source: 'import', notes, pedal: [], bars: [0, 4, 8, 12], duration: 16, bpm: 60, timeSignature: [4, 4] };
}

const hand = (s: Song, h: 'L' | 'R') => s.notes.filter((n) => n.hand === h);

describe('arranger by level', () => {
  it('finds the vocal track in a band file, by name and by shape', () => {
    const s = band();
    const byName = findMelody(s, { 0: 'Strings', 1: 'Bass', 2: 'Lead vocal' });
    expect(byName.from).toBe('track');
    expect(byName.notes.map((n) => n.pitch).slice(0, 4)).toEqual([76, 77, 79, 76]);
    // Without names it still prefers the one-note-at-a-time line over the pad.
    expect(findMelody(s).notes.every((n) => n.track === 2)).toBe(true);
  });

  it('snaps the melody to the beat grid', () => {
    const beats = [0, 1, 2, 3];
    const q = quantizeMelody([note(72, 0.05, 0.4, 0), note(74, 0.27, 0.2, 0), note(76, 1.52, 0.4, 0)], beats, 2);
    expect(q.map((n) => n.time)).toEqual([0, 0.5, 1.5]);
    expect(beatTimes(piano)).toHaveLength(16);
  });

  it('adds more left hand with each level, always under the melody', () => {
    const counts = [1, 2, 3, 4, 5].map((l) => hand(arrangeLevel(piano, l).song, 'L').length);
    expect(counts[0]).toBe(4); // a root per bar
    expect(counts[3]).toBe(16); // a note per beat
    expect(counts[4]).toBe(32); // eighths
    for (let k = 1; k < counts.length; k++) expect(counts[k]).toBeGreaterThanOrEqual(counts[k - 1]);
    for (let l = 1; l <= 5; l++) {
      const s = arrangeLevel(piano, l).song;
      for (const n of hand(s, 'L')) {
        const over = hand(s, 'R').filter((m) => m.time < n.time + n.duration && m.time + m.duration > n.time);
        for (const m of over) expect(n.pitch).toBeLessThan(m.pitch);
      }
    }
  });

  it('keeps the easy levels in eighths, the middle of the keyboard and without pedal', () => {
    const one = arrangeLevel(piano, 1).song;
    const r = hand(one, 'R');
    expect(r.every((n) => Math.abs(n.time * 2 - Math.round(n.time * 2)) < 1e-6)).toBe(true);
    expect(r.length).toBeLessThan(hand(arrangeLevel(piano, 4).song, 'R').length);
    expect(one.pedal).toHaveLength(0);
    expect(arrangeLevel(piano, 5).song.pedal.length).toBeGreaterThan(0);
    // Roots of the four bars: C F G C.
    expect(hand(one, 'L').map((n) => n.pitch % 12)).toEqual([0, 5, 7, 0]);
  });

  it('gives a bare melody an accompaniment', () => {
    const tune = { ...piano, notes: hand(piano, 'R') };
    expect(hand(arrangeLevel(tune, 3).song, 'L').length).toBeGreaterThan(0);
  });

  it('is easier at level 1 than the band original, and levels grow', () => {
    const s = band();
    const easy = arrangeLevel(s, 1, { trackNames: { 2: 'Voice' } });
    const hard = arrangeLevel(s, 5, { trackNames: { 2: 'Voice' } });
    expect(easy.level).toBeLessThanOrEqual(hard.level);
    expect(easy.song.notes.length).toBeLessThan(s.notes.length);
  });
});
