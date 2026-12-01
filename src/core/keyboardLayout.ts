import { isBlack } from './notes';

export interface KeyRect {
  pitch: number;
  x: number;
  w: number;
  black: boolean;
}

/** Expand a pitch range so it starts and ends on white keys. */
export function snapRange(min: number, max: number): [number, number] {
  let lo = min;
  let hi = max;
  while (isBlack(lo)) lo--;
  while (isBlack(hi)) hi++;
  return [lo, hi];
}

/**
 * Geometry of a keyboard from `min` to `max` (inclusive) spread over `width`.
 * Shared by the on-screen keyboard and the falling-notes view so they line up.
 */
export function layoutKeys(min: number, max: number, width: number): KeyRect[] {
  const [lo, hi] = snapRange(min, max);
  let whites = 0;
  for (let p = lo; p <= hi; p++) if (!isBlack(p)) whites++;
  const ww = width / whites;
  const bw = ww * 0.62;
  const keys: KeyRect[] = [];
  let wi = 0;
  for (let p = lo; p <= hi; p++) {
    if (isBlack(p)) {
      // Slight offsets like a real keyboard (C# left-ish, D# right-ish...).
      const pc = p % 12;
      const shift = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 }[pc] ?? 0;
      keys.push({ pitch: p, x: wi * ww - bw / 2 + shift * bw, w: bw, black: true });
    } else {
      keys.push({ pitch: p, x: wi * ww, w: ww, black: false });
      wi++;
    }
  }
  return keys;
}

/** Find the key under x/y (black keys win, they are on top). */
export function hitTestKey(keys: KeyRect[], x: number, y: number, height: number): number | null {
  const blackH = height * 0.62;
  if (y <= blackH) {
    const b = keys.find((k) => k.black && x >= k.x && x < k.x + k.w);
    if (b) return b.pitch;
  }
  const w = keys.find((k) => !k.black && x >= k.x && x < k.x + k.w);
  return w ? w.pitch : null;
}
