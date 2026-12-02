/**
 * Key signatures: n > 0 sharps, n < 0 flats (−7…7).
 */
export const KEY_SIGS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];

const MAJOR: Record<number, [string, string]> = {
  0: ['C', ''], 1: ['G', ''], 2: ['D', ''], 3: ['A', ''], 4: ['E', ''], 5: ['B', ''], 6: ['F', '#'], 7: ['C', '#'],
  [-1]: ['F', ''], [-2]: ['B', 'b'], [-3]: ['E', 'b'], [-4]: ['A', 'b'], [-5]: ['D', 'b'], [-6]: ['G', 'b'], [-7]: ['C', 'b'],
};
const MINOR: Record<number, [string, string]> = {
  0: ['A', ''], 1: ['E', ''], 2: ['B', ''], 3: ['F', '#'], 4: ['C', '#'], 5: ['G', '#'], 6: ['D', '#'], 7: ['A', '#'],
  [-1]: ['D', ''], [-2]: ['G', ''], [-3]: ['C', ''], [-4]: ['F', ''], [-5]: ['B', 'b'], [-6]: ['E', 'b'], [-7]: ['A', 'b'],
};
const SOL: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

export function keyLabel(n: number, minor: boolean, naming: 'solfege' | 'letter'): string {
  const [l, acc] = (minor ? MINOR : MAJOR)[n];
  return (naming === 'solfege' ? SOL[l] : l) + (acc === '#' ? '♯' : acc === 'b' ? '♭' : '');
}

/** Pitch class of the tonic. */
export function tonicPc(n: number, minor: boolean): number {
  return (((7 * n + (minor ? 9 : 0)) % 12) + 12) % 12;
}

/** Order in which accidentals are written. */
export const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** Staff steps (0 = bottom line) of each accidental, treble clef; bass = 2 lower. */
const SHARP_STEPS = [8, 5, 9, 6, 3, 7, 4];
const FLAT_STEPS = [4, 7, 3, 6, 2, 5, 1];

export function signatureSteps(n: number, clef: 'treble' | 'bass'): number[] {
  const steps = (n >= 0 ? SHARP_STEPS : FLAT_STEPS).slice(0, Math.abs(n));
  return clef === 'treble' ? steps : steps.map((s) => s - 2);
}

/** Letters altered by the signature, e.g. 2 -> ['F', 'C']. */
export function alteredLetters(n: number): string[] {
  return (n >= 0 ? SHARP_ORDER : FLAT_ORDER).slice(0, Math.abs(n));
}

/** Circle of fifths, clockwise from the top (F♯/G♭ shown as F♯). */
export const CIRCLE = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1];
