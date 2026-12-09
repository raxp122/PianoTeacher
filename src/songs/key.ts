import type { Song } from './types';

// Krumhansl–Kessler key profiles.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function corr(a: number[], b: number[]): number {
  const ma = a.reduce((x, y) => x + y, 0) / 12;
  const mb = b.reduce((x, y) => x + y, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}

/** Most likely key of a song (pitch class of the tonic, minor or major), from note durations. */
export function estimateKey(song: Pick<Song, 'notes'>): { root: number; minor: boolean } {
  const w = new Array(12).fill(0);
  for (const n of song.notes) w[n.pitch % 12] += Math.min(n.duration, 2);
  let best = { root: 0, minor: false, r: -Infinity };
  for (let root = 0; root < 12; root++) {
    const rot = (p: number[]) => p.map((_, i) => p[(i - root + 12) % 12]);
    const rM = corr(w, rot(MAJOR));
    const rm = corr(w, rot(MINOR));
    if (rM > best.r) best = { root, minor: false, r: rM };
    if (rm > best.r) best = { root, minor: true, r: rm };
  }
  return { root: best.root, minor: best.minor };
}
