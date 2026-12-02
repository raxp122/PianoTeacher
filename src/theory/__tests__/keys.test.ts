import { describe, expect, it } from 'vitest';
import { alteredLetters, keyLabel, signatureSteps, tonicPc } from '../keys';

describe('key signatures', () => {
  it('names keys and their relative minors', () => {
    expect(keyLabel(2, false, 'letter')).toBe('D');
    expect(keyLabel(2, true, 'letter')).toBe('B');
    expect(keyLabel(-3, false, 'solfege')).toBe('Mi♭');
    expect(keyLabel(-3, true, 'solfege')).toBe('Do');
    expect(keyLabel(6, false, 'letter')).toBe('F♯');
  });
  it('gives tonic pitch classes', () => {
    expect(tonicPc(0, false)).toBe(0);
    expect(tonicPc(-1, false)).toBe(5); // F
    expect(tonicPc(3, true)).toBe(6); // F# minor
    expect(tonicPc(-2, true)).toBe(7); // G minor
  });
  it('places accidentals on the staff', () => {
    expect(alteredLetters(3)).toEqual(['F', 'C', 'G']);
    expect(alteredLetters(-2)).toEqual(['B', 'E']);
    expect(signatureSteps(1, 'treble')).toEqual([8]); // F5 top line
    expect(signatureSteps(1, 'bass')).toEqual([6]); // F3 fourth line
    expect(signatureSteps(-1, 'treble')).toEqual([4]); // B4 middle line
  });
});
