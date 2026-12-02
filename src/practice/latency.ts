/**
 * Input latency estimate from a tap-along test: the player plays along with
 * a click, and we measure how late (on average) the notes arrive compared
 * with the scheduled clicks. That delay sums up audio output latency, the
 * MIDI/USB path and the player's own anticipation, which is exactly what the
 * practice engine has to compensate.
 */
export interface LatencyResult {
  /** Median offset in ms (positive = notes arrive after the click). */
  ms: number;
  /** Median absolute deviation from `ms`: how steady the taps were. */
  spreadMs: number;
  /** Taps that matched a click. */
  count: number;
}

/** Pairs each tap with the nearest click (within half a beat) and returns a robust estimate. */
export function estimateLatency(clicks: number[], taps: number[], periodMs: number): LatencyResult | null {
  const used = new Set<number>();
  const offsets: number[] = [];
  for (const tap of taps) {
    let best = -1;
    let bestD = Infinity;
    clicks.forEach((c, i) => {
      const d = Math.abs(tap - c);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best < 0 || used.has(best) || bestD > periodMs / 2) continue;
    used.add(best);
    offsets.push(tap - clicks[best]);
  }
  if (offsets.length < 4) return null;
  const ms = median(offsets);
  const spreadMs = median(offsets.map((o) => Math.abs(o - ms)));
  return { ms: Math.round(ms), spreadMs: Math.round(spreadMs), count: offsets.length };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
