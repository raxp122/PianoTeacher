import type { Hand } from './types';

export interface RawNote {
  pitch: number;
  time: number;
  duration: number;
}

const MAX_SPAN = 14; // ~ a ninth: comfortable reach for one hand
const ONSET_WINDOW = 0.035;

/**
 * Assign each note to a hand when the file doesn't tell us.
 * Walks the piece onset by onset and, for every chord, picks the split
 * point that keeps each hand close to where it was and within reach.
 * Returns hands in the same order as `notes` (which must be time-sorted).
 */
export function splitHands(notes: RawNote[]): Hand[] {
  const hands: Hand[] = new Array(notes.length);
  let posL = 48;
  let posR = 67;
  let i = 0;
  while (i < notes.length) {
    let j = i + 1;
    while (j < notes.length && notes[j].time - notes[i].time < ONSET_WINDOW) j++;
    const idx = [];
    for (let k = i; k < j; k++) idx.push(k);
    idx.sort((a, b) => notes[a].pitch - notes[b].pitch);
    const pitches = idx.map((k) => notes[k].pitch);
    let best = 0;
    let bestCost = Infinity;
    for (let s = 0; s <= pitches.length; s++) {
      const L = pitches.slice(0, s);
      const R = pitches.slice(s);
      let cost = 0;
      for (const p of L) cost += Math.abs(p - posL);
      for (const p of R) cost += Math.abs(p - posR);
      if (L.length && L[L.length - 1] - L[0] > MAX_SPAN) cost += 200;
      if (R.length && R[R.length - 1] - R[0] > MAX_SPAN) cost += 200;
      if (L.length > 5) cost += 100;
      if (R.length > 5) cost += 100;
      // Left hand above right hand is unusual.
      if (L.length && R.length && L[L.length - 1] > R[0]) cost += 50;
      if (cost < bestCost) {
        bestCost = cost;
        best = s;
      }
    }
    const L = pitches.slice(0, best);
    const R = pitches.slice(best);
    idx.forEach((k, n) => (hands[k] = n < best ? 'L' : 'R'));
    // Move hand positions towards what they just played (smoothed).
    if (L.length) posL = posL * 0.4 + (L.reduce((a, b) => a + b, 0) / L.length) * 0.6;
    if (R.length) posR = posR * 0.4 + (R.reduce((a, b) => a + b, 0) / R.length) * 0.6;
    // Keep hands apart so they don't collapse onto each other.
    if (posR - posL < 7) {
      const mid = (posR + posL) / 2;
      posL = mid - 3.5;
      posR = mid + 3.5;
    }
    i = j;
  }
  return hands;
}

const RIGHT_NAMES = /(right|destra|\brh\b|treble|upper|melod|soprano|mano ?d)/i;
const LEFT_NAMES = /(left|sinistra|\blh\b|bass|lower|accomp|mano ?s)/i;

export function handFromTrackName(name: string): Hand | null {
  if (RIGHT_NAMES.test(name)) return 'R';
  if (LEFT_NAMES.test(name)) return 'L';
  return null;
}
