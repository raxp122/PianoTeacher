import { describe, expect, it } from 'vitest';
import { spell, spellSong } from '../sheet';

describe('sheet spelling', () => {
  it('spells pitches on staff steps', () => {
    expect(spell(60)).toEqual({ step: 4 * 7, acc: '' }); // C4
    expect(spell(61)).toEqual({ step: 4 * 7, acc: '#' }); // C#4
    expect(spell(63)).toEqual({ step: 4 * 7 + 2, acc: 'b' }); // Eb4
    expect(spell(70)).toEqual({ step: 4 * 7 + 6, acc: 'b' }); // Bb4
    expect(spell(64).step - spell(43).step).toBe(12); // E4 is 12 staff steps above G2
  });

  it('respells by melodic direction', () => {
    expect(spell(63, '#')).toEqual({ step: 4 * 7 + 1, acc: '#' }); // D#4
    expect(spell(61, 'b')).toEqual({ step: 4 * 7 + 1, acc: 'b' }); // Db4
    const n = (pitch: number, i: number) => ({ pitch, hand: 'R', time: i });
    // Für Elise: E D# E -> D#
    expect(spellSong([n(76, 0), n(75, 1), n(76, 2)])[1]).toBe('#');
    // D Eb D -> Eb
    expect(spellSong([n(62, 0), n(63, 1), n(62, 2)])[1]).toBe('b');
  });
});
