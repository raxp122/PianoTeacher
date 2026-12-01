import { describe, expect, it } from 'vitest';
import { chordLabel, detectChord, intervalName } from '../chords';
import { noteName } from '../notes';

describe('detectChord', () => {
  it('finds C major in root position', () => {
    const m = detectChord([60, 64, 67])!;
    expect(chordLabel(m, 'letter')).toBe('C');
    expect(m.inversion).toBe(0);
  });
  it('finds first inversion', () => {
    const m = detectChord([64, 67, 72])!;
    expect(chordLabel(m, 'solfege')).toBe('Do/Mi');
    expect(m.inversion).toBe(1);
  });
  it('finds A minor 7', () => {
    expect(chordLabel(detectChord([57, 60, 64, 67])!, 'letter')).toBe('Am7');
  });
  it('finds G7 regardless of doubling', () => {
    expect(chordLabel(detectChord([43, 55, 59, 62, 65])!, 'letter')).toBe('G7');
  });
  it('returns null for single notes', () => {
    expect(detectChord([60])).toBeNull();
    expect(detectChord([60, 72])).toBeNull();
  });
});

describe('names', () => {
  it('names notes', () => {
    expect(noteName(60, 'solfege')).toBe('Do4');
    expect(noteName(69, 'letter')).toBe('A4');
  });
  it('names intervals', () => {
    expect(intervalName(7, 'it')).toBe('5ª giusta');
    expect(intervalName(4, 'en')).toBe('major 3rd');
  });
});
