import type { Hand, Song, SongNote } from './types';

/**
 * Estimated difficulty of a song: level 1–5 plus the hardest bars.
 * Per bar: speed (attacks per second), chords (notes at once, hand span),
 * leaps, black keys and hand independence (the hands moving at different times).
 */
export interface Difficulty {
  level: number;
  score: number;
  /** Score of every bar. */
  bars: number[];
  /** The hardest bars (0-based), worst first, only those clearly above the song's average. */
  hardest: number[];
}

const ONSET = 0.035;
const BLACK = new Set([1, 3, 6, 8, 10]);
/** Score thresholds for levels 2..5. */
const LEVELS = [2.2, 3.4, 4.6, 5.8];

interface Cluster { time: number; pitches: number[] }

function clustersOf(notes: SongNote[]): Cluster[] {
  const out: Cluster[] = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && n.time - last.time <= ONSET) last.pitches.push(n.pitch);
    else out.push({ time: n.time, pitches: [n.pitch] });
  }
  return out;
}

function barScore(byHand: Record<Hand, Cluster[]>, prevTop: Record<Hand, number | null>, dur: number): number {
  let s = 0;
  const onsets: Record<Hand, number[]> = { L: [], R: [] };
  for (const h of ['R', 'L'] as Hand[]) {
    const cs = byHand[h];
    if (!cs.length) continue;
    const density = cs.length / dur;
    const poly = cs.reduce((a, c) => a + c.pitches.length, 0) / cs.length;
    const span = Math.max(...cs.map((c) => Math.max(...c.pitches) - Math.min(...c.pitches)));
    let leap = 0;
    let prev = prevTop[h];
    for (const c of cs) {
      const ref = h === 'R' ? Math.max(...c.pitches) : Math.min(...c.pitches);
      if (prev !== null) leap = Math.max(leap, Math.abs(ref - prev));
      prev = ref;
    }
    prevTop[h] = prev;
    const all = cs.flatMap((c) => c.pitches);
    const black = all.filter((p) => BLACK.has(p % 12)).length / all.length;
    s += 0.45 * Math.min(density, 10) + 0.7 * (poly - 1) + 0.12 * Math.max(0, span - 7) + 0.06 * Math.max(0, Math.min(leap, 24) - 7) + 1.2 * black;
    onsets[h] = cs.map((c) => c.time);
  }
  // Hands moving at different times are harder than playing together.
  if (onsets.L.length && onsets.R.length) {
    // What's hard is the quieter hand striking on its own, between the other hand's notes;
    // a left hand that just holds a note under a moving melody is not.
    const shared = (a: number[], b: number[]) => a.filter((t) => b.some((u) => Math.abs(t - u) <= ONSET)).length;
    const [few, many] = onsets.L.length <= onsets.R.length ? [onsets.L, onsets.R] : [onsets.R, onsets.L];
    const apart = 1 - shared(few, many) / few.length;
    s += 0.8 + 1.4 * Math.max(0, apart) * Math.min(1, few.length / 3);
  }
  return s;
}

export function estimateDifficulty(song: Song): Difficulty {
  const bars = song.bars.length ? song.bars : [0];
  const prevTop: Record<Hand, number | null> = { L: null, R: null };
  const scores: number[] = [];
  let i0 = 0;
  for (let b = 0; b < bars.length; b++) {
    const start = bars[b];
    const end = bars[b + 1] ?? song.duration;
    const dur = Math.max(0.2, (end - start));
    const inBar: SongNote[] = [];
    while (i0 < song.notes.length && song.notes[i0].time < start - 1e-6) i0++;
    for (let i = i0; i < song.notes.length && song.notes[i].time < end - 1e-6; i++) inBar.push(song.notes[i]);
    const byHand = { R: clustersOf(inBar.filter((n) => n.hand === 'R')), L: clustersOf(inBar.filter((n) => n.hand === 'L')) };
    scores.push(inBar.length ? barScore(byHand, prevTop, dur) : 0);
  }
  const played = scores.filter((x) => x > 0).sort((a, b) => b - a);
  const top = played.slice(0, Math.max(1, Math.ceil(played.length / 4)));
  const score = top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0;
  const level = 1 + LEVELS.filter((t) => score >= t).length;
  const mean = played.length ? played.reduce((a, b) => a + b, 0) / played.length : 0;
  const hardest = scores
    .map((v, i) => [v, i] as const)
    .filter(([v]) => v > mean * 1.25 && v > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5)
    .map(([, i]) => i);
  return { level, score, bars: scores, hardest };
}
