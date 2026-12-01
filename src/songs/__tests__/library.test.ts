import { describe, expect, it } from 'vitest';
import { builtinSongs, SPECS } from '../library';
import { parsePitch, parseVoice } from '../notation';

describe('notation', () => {
  it('parses pitches', () => {
    expect(parsePitch('C4')).toBe(60);
    expect(parsePitch('A0')).toBe(21);
    expect(parsePitch('F#3')).toBe(54);
    expect(parsePitch('Bb4')).toBe(70);
  });
  it('parses lengths, dots, chords and rests', () => {
    const { notes, end } = parseVoice('C4/q. D4/e r/h E4+G4/q');
    expect(end).toBe(5);
    expect(notes.map((n) => [n.pitch, n.beat, n.beats])).toEqual([
      [60, 0, 1.5], [62, 1.5, 0.5], [64, 4, 1], [67, 4, 1],
    ]);
  });
});

describe('library', () => {
  it('builds every song with consistent voices', () => {
    for (const song of builtinSongs()) {
      expect(song.notes.length, song.id).toBeGreaterThan(0);
      expect(song.bars.length, song.id).toBeGreaterThan(1);
    }
  });
  it('all voices of a song have the same length', () => {
    for (const spec of SPECS) {
      const ends = [...spec.R, ...spec.L].map((v) => parseVoice(v).end);
      expect(new Set(ends).size, spec.id).toBe(1);
    }
  });
});
