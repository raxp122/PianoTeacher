export type NoteNaming = 'solfege' | 'letter';

const SOLFEGE = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const LETTER = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** Lowest and highest key of an 88-key piano (A0..C8). */
export const PIANO_MIN = 21;
export const PIANO_MAX = 108;

export function isBlack(pitch: number): boolean {
  return [1, 3, 6, 8, 10].includes(((pitch % 12) + 12) % 12);
}

export function pitchClassName(pitch: number, naming: NoteNaming): string {
  const pc = ((pitch % 12) + 12) % 12;
  return (naming === 'solfege' ? SOLFEGE : LETTER)[pc];
}

/** Scientific octave: MIDI 60 = C4 / Do4. */
export function noteName(pitch: number, naming: NoteNaming, withOctave = true): string {
  const octave = Math.floor(pitch / 12) - 1;
  return pitchClassName(pitch, naming) + (withOctave ? octave : '');
}

export function pitchToFrequency(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export function frequencyToPitch(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}
