/** Rhythm reading: generated bars of 4/4 and timing evaluation of taps. */
export interface RToken {
  beats: number; // length in quarter notes
  rest: boolean;
  dotted?: boolean;
}

type Pattern = RToken[];
const n = (beats: number, dotted = false): RToken => ({ beats, rest: false, dotted });
const r = (beats: number): RToken => ({ beats, rest: true });

/** Patterns filling one beat (or more), per level (each level includes the previous). */
const LEVELS: Pattern[][] = [
  // 1: whole, half, quarter, quarter rest
  [[n(1)], [n(1)], [n(1)], [r(1)], [n(2)], [n(2)], [n(4)]],
  // 2: eighth pairs, half rest, dotted half
  [[n(0.5), n(0.5)], [n(0.5), n(0.5)], [r(2)], [n(3, true)]],
  // 3: dotted quarter + eighth, eighth rests, syncopation
  [[n(1.5, true), n(0.5)], [r(0.5), n(0.5)], [n(0.5), r(0.5)], [n(0.5), n(1), n(0.5)]],
  // 4: sixteenths
  [[n(0.25), n(0.25), n(0.25), n(0.25)], [n(0.5), n(0.25), n(0.25)], [n(0.25), n(0.25), n(0.5)], [n(0.75, true), n(0.25)]],
];

const len = (p: Pattern) => p.reduce((a, t) => a + t.beats, 0);

export function generateBars(level: number, bars: number, rnd: () => number = Math.random): RToken[][] {
  const pool = LEVELS.slice(0, Math.max(1, Math.min(4, level))).flat();
  const out: RToken[][] = [];
  for (let b = 0; b < bars; b++) {
    let bar: RToken[] = [];
    for (let tries = 0; tries < 50; tries++) {
      bar = [];
      let pos = 0;
      while (pos < 4) {
        // Patterns must not cross the middle of the bar unless they start on a beat and fit.
        const fits = pool.filter((p) => pos + len(p) <= 4 && (len(p) < 2 || pos % 1 === 0) && !(len(p) === 2 && pos === 1) && !(len(p) === 3 && pos !== 0) && !(len(p) === 4 && pos !== 0));
        const p = fits[Math.floor(rnd() * fits.length)];
        bar.push(...p.map((t) => ({ ...t })));
        pos += len(p);
      }
      // At least two notes per bar and not only rests.
      if (bar.filter((t) => !t.rest).length >= 2 || (bar.length === 1 && !bar[0].rest)) break;
    }
    out.push(bar);
  }
  return out;
}

/** Onset times (in beats from the first downbeat) of the notes, rests excluded. */
export function onsets(bars: RToken[][]): number[] {
  const out: number[] = [];
  let pos = 0;
  for (const bar of bars) for (const t of bar) { if (!t.rest) out.push(pos); pos += t.beats; }
  return out;
}

export interface RhythmScore {
  /** For each expected onset: offset in ms (+ late, − early) or null if missed. */
  offsets: (number | null)[];
  extra: number;
  hits: number;
  accuracy: number;
}

/** Match taps (seconds from the first downbeat) to expected onsets greedily by time. */
export function scoreTaps(expectedBeats: number[], taps: number[], bpm: number): RhythmScore {
  const spb = 60 / bpm;
  const win = Math.min(0.2, spb * 0.3);
  const exp = expectedBeats.map((b) => b * spb);
  const used = new Set<number>();
  const offsets: (number | null)[] = exp.map((e) => {
    let best = -1;
    let bestD = Infinity;
    taps.forEach((t, i) => {
      if (used.has(i)) return;
      const d = Math.abs(t - e);
      if (d <= win && d < bestD) { best = i; bestD = d; }
    });
    if (best < 0) return null;
    used.add(best);
    return Math.round((taps[best] - e) * 1000);
  });
  const hits = offsets.filter((o) => o !== null).length;
  const extra = taps.length - used.size;
  return { offsets, extra, hits, accuracy: exp.length ? hits / (exp.length + extra) : 1 };
}
