import type { Hand, Song, SongNote } from '../songs/types';

/**
 * Automatic fingering (1 = thumb … 5 = little finger) with dynamic
 * programming: for each hand, the sequence of finger assignments with the
 * lowest total "effort". Rules follow standard piano pedagogy: comfortable
 * spans per finger pair, thumb passing under fingers 2–4 (and fingers
 * crossing over the thumb), no other crossings, avoid thumb/5th on black
 * keys, same finger for a repeated note, natural finger sets for chords.
 * The left hand is the mirror image of the right.
 */

// Comfortable distance in semitones from finger a to a higher finger b (a < b), right hand ascending.
const COMFORT: Record<string, [number, number]> = {
  '1-2': [1, 5], '1-3': [3, 7], '1-4': [5, 9], '1-5': [7, 10],
  '2-3': [1, 3], '2-4': [3, 5], '2-5': [5, 7],
  '3-4': [1, 2], '3-5': [3, 5],
  '4-5': [1, 3],
};

/** Cost per finger of landing a leap on the "wrong" side of the hand. */
const LEAP_SIDE = 0.6;

const isBlack = (p: number) => [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);

function outside(x: number, [lo, hi]: [number, number]) {
  return x < lo ? lo - x : x > hi ? x - hi : 0;
}

/** Effort of going from (p1, f1) to (p2, f2), right-hand geometry (d already mirrored for LH). */
export function pairCost(d: number, f1: number, f2: number, samePenalty = 10): number {
  if (Math.abs(d) > 12) return 1; // a leap: the hand moves anyway
  if (f1 === f2) return d === 0 ? 0 : samePenalty;
  if (d === 0) return 1;
  const up = d > 0;
  const ad = Math.abs(d);
  if (up && f2 > f1) return outside(ad, COMFORT[`${f1}-${f2}`]);
  if (!up && f2 < f1) return outside(ad, COMFORT[`${f2}-${f1}`]);
  // Crossings: only the thumb passing under (up) / fingers over the thumb (down).
  if (up && f2 === 1 && f1 >= 2 && f1 <= 4) return ({ 2: 2.5, 3: 1.5, 4: 2 } as Record<number, number>)[f1] + outside(ad, [1, 4]);
  if (!up && f1 === 1 && f2 >= 2 && f2 <= 4) return ({ 2: 2.5, 3: 1.5, 4: 2 } as Record<number, number>)[f2] + outside(ad, [1, 4]);
  return 8 + ad * 0.2;
}

function keyCost(p: number, f: number, inChord: boolean): number {
  if (!isBlack(p)) return 0;
  if (f === 1) return inChord ? 1 : 3;
  if (f === 5) return 1;
  return 0;
}

interface Group { idx: number[]; pitches: number[] }
interface Cand { fingers: number[]; cost: number }

/** All increasing finger sets of size k (lowest pitch first, RH geometry). */
function combos(k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) { out.push(acc); return; }
    for (let f = start; f <= 5; f++) rec(f + 1, [...acc, f]);
  };
  rec(1, []);
  return out;
}

/** Fingers for one hand's notes (time-sorted). Returns a finger per note. */
export function fingerHand(notes: { pitch: number; time: number }[], hand: Hand): number[] {
  const mirror = hand === 'L' ? -1 : 1;
  // Group simultaneous notes into chords; work in mirrored pitch space for the LH.
  const groups: Group[] = [];
  notes.forEach((n, i) => {
    const g = groups[groups.length - 1];
    if (g && Math.abs(notes[g.idx[0]].time - n.time) < 0.03) g.idx.push(i);
    else groups.push({ idx: [i], pitches: [] });
  });
  for (const g of groups) {
    g.idx.sort((a, b) => mirror * (notes[a].pitch - notes[b].pitch));
    if (g.idx.length > 5) g.idx = g.idx.slice(0, 5);
    g.pitches = g.idx.map((i) => notes[i].pitch * mirror);
  }
  const cands = groups.map((g): Cand[] =>
    combos(g.pitches.length).map((fs) => {
      let c = 0;
      for (let j = 1; j < fs.length; j++) {
        const span = g.pitches[j] - g.pitches[j - 1];
        const [lo, hi] = COMFORT[`${fs[j - 1]}-${fs[j]}`];
        c += outside(span, [lo, hi + 2]) * 1.5; // chords may stretch a little
        // Prefer finger spacing that follows the interval (about one finger per white-key step pair).
        c += 0.8 * Math.abs(fs[j] - fs[j - 1] - Math.max(1, Math.round(span / 2)));
      }
      fs.forEach((f, j) => { c += keyCost(g.pitches[j] * mirror, f, fs.length > 1); });
      return { fingers: fs, cost: c };
    }),
  );
  // Viterbi over groups.
  const best: number[][] = cands.map((cs) => cs.map(() => Infinity));
  const back: number[][] = cands.map((cs) => cs.map(() => -1));
  cands[0]?.forEach((c, j) => { best[0][j] = c.cost; });
  for (let i = 1; i < groups.length; i++) {
    const a = groups[i - 1];
    const b = groups[i];
    cands[i].forEach((cb, j) => {
      for (let k = 0; k < cands[i - 1].length; k++) {
        const ca = cands[i - 1][k];
        // Between two chords the whole hand repositions: same finger moving is normal.
        const same = a.pitches.length > 1 && b.pitches.length > 1 ? 1 : 10;
        const dLo = b.pitches[0] - a.pitches[0];
        const dHi = b.pitches[b.pitches.length - 1] - a.pitches[a.pitches.length - 1];
        const fLo = cb.fingers[0];
        const fHi = cb.fingers[cb.fingers.length - 1];
        // On a leap the hand lands in a new position: arriving from above, the
        // lowest note goes to the thumb side; arriving from below, the highest
        // note to the little-finger side (LH mirrored: bass with 5, chord above
        // ending on the thumb).
        // The note you leap away from follows the same logic (leaving upwards
        // from the thumb side, downwards from the little-finger side).
        const pLo = ca.fingers[0];
        const pHi = ca.fingers[ca.fingers.length - 1];
        const lo = pairCost(dLo, pLo, fLo, same) + (dLo < -12 ? (fLo - 1 + 5 - pHi) * LEAP_SIDE : 0);
        const hi = pairCost(dHi, pHi, fHi, same) + (dHi > 12 ? (5 - fHi + pLo - 1) * LEAP_SIDE : 0);
        const cost = best[i - 1][k] + (lo + hi) / 2 + cb.cost;
        if (cost < best[i][j]) { best[i][j] = cost; back[i][j] = k; }
      }
    });
  }
  const out = new Array<number>(notes.length).fill(0);
  if (!groups.length) return out;
  let j = best[groups.length - 1].indexOf(Math.min(...best[groups.length - 1]));
  for (let i = groups.length - 1; i >= 0; i--) {
    groups[i].idx.forEach((ni, m) => { out[ni] = cands[i][j].fingers[m]; });
    j = back[i][j];
  }
  return out;
}

/** Copy of the song where notes without a finger get a suggested one. */
export function withSuggestedFingering(song: Song): Song {
  if (song.notes.every((n) => n.finger)) return song;
  const notes: SongNote[] = song.notes.map((n) => ({ ...n }));
  for (const hand of ['R', 'L'] as Hand[]) {
    const idx = notes.map((n, i) => (n.hand === hand ? i : -1)).filter((i) => i >= 0);
    const fs = fingerHand(idx.map((i) => notes[i]), hand);
    idx.forEach((i, k) => { if (!notes[i].finger) notes[i].finger = fs[k]; });
  }
  return { ...song, notes };
}
