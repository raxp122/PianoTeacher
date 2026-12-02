import { describe, expect, it } from 'vitest';
import { noteToPitch } from '../reading';
import { CHORDS, INTERVALS, makeChord, makeInterval, noteAbove, playsChord, questionPitches } from '../questions';

const label = (n: { letter: string; acc: string; octave: number }) => `${n.letter}${n.acc}${n.octave}`;

describe('theory questions', () => {
  it('spells intervals correctly', () => {
    const E4 = { letter: 'E' as const, acc: '' as const, octave: 4 };
    expect(label(noteAbove(E4, 2, 4)!)).toBe('G#4'); // major third above E is G#, not Ab
    expect(label(noteAbove({ letter: 'D', acc: '', octave: 4 }, 5, 8)!)).toBe('Bb4'); // minor sixth
    expect(noteAbove({ letter: 'F', acc: 'b', octave: 4 }, 2, 3)).toBeNull(); // would need Abb
  });

  it('generates every interval with the right size', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const def of INTERVALS) for (let i = 0; i < 20; i++) {
      const q = makeInterval(def, rnd);
      const [a, b] = questionPitches(q);
      expect(b - a, def.id).toBe(def.semis);
    }
  });

  it('builds chords and inversions', () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const def of CHORDS) for (const inv of [0, 1, 2]) for (let i = 0; i < 10; i++) {
      const q = makeChord(def, inv, rnd);
      const ps = questionPitches(q);
      expect(ps).toEqual([...ps].sort((x, y) => x - y));
      const root = noteToPitch(q.root) % 12;
      expect(((ps[0] % 12) - root + 12) % 12).toBe([0, def.third, def.fifth][inv]);
    }
  });

  it('checks played chords including the bass', () => {
    const q = makeChord(CHORDS[0], 1, () => 0.05, false); // C major, 1st inversion: E G C
    expect(questionPitches(q).map((p) => p % 12)).toEqual([4, 7, 0]);
    expect(playsChord(q, [52, 55, 60])).toBe(true); // E3 G3 C4
    expect(playsChord(q, [64, 67, 72, 76])).toBe(true); // doubled E on top is fine
    expect(playsChord(q, [48, 52, 55])).toBe(false); // root position: wrong bass
    expect(playsChord(q, [52, 56, 60])).toBe(false); // wrong notes
  });
});
