import type { AudioAnalysis, Chroma } from './analyze';
import type { Song } from '../songs/types';

/**
 * Where a score sits in a recording. With `beats` (the recording time of each
 * score beat, `period` apart in the score) the recording may speed up and slow
 * down; otherwise recording time = offset + rate × song time. `offset` is also
 * the listener's own nudge on top of the beat map.
 */
export interface AudioMap { offset: number; rate: number; beats?: number[]; period?: number; v?: number }

/** Bump when alignment improves: linked recordings are lined up again on load. */
export const ALIGN_VERSION = 2;

/** Recording time for a lesson time. */
export function audioTimeAt(m: AudioMap, t: number): number {
  const b = m.beats, p = m.period;
  if (!b || !p || b.length < 2) return m.offset + m.rate * t;
  const x = t / p;
  const k = Math.min(b.length - 2, Math.max(0, Math.floor(x)));
  return m.offset + b[k] + (b[k + 1] - b[k]) * (x - k);
}

/** How fast the recording runs against the lesson around time t (1 = same speed). */
export function audioRateAt(m: AudioMap, t: number): number {
  const b = m.beats, p = m.period;
  if (!b || !p || b.length < 2) return m.rate;
  // Over a bar or so, so small beat wobbles don't keep changing the speed.
  const k = Math.min(b.length - 1, Math.max(0, Math.floor(t / p)));
  const a = Math.max(0, k - 2), z = Math.min(b.length - 1, k + 2);
  return z > a ? (b[z] - b[a]) / ((z - a) * p) : m.rate;
}

/** What the recording sounds like: onset strength and chroma (treble and bass). */
export interface RecordingFeatures {
  env: Float64Array;
  /** Onset frames per second. */
  rate: number;
  chroma: Chroma;
}

/** The score beat by beat: pitch classes above and below the bass line, unit length. */
function beatProfiles(song: Song, period: number) {
  const n = Math.max(1, Math.ceil(song.duration / period));
  const treble = Array.from({ length: n }, () => new Float64Array(12));
  const bass = Array.from({ length: n }, () => new Float64Array(12));
  const weight = new Float64Array(n);
  for (const note of song.notes) {
    const a = note.time, b = note.time + Math.max(note.duration, 0.05);
    for (let k = Math.max(0, Math.floor(a / period)); k < n && k * period < b; k++) {
      const w = Math.min(b, (k + 1) * period) - Math.max(a, k * period);
      if (w <= 0) continue;
      (note.pitch < 55 ? bass : treble)[k][note.pitch % 12] += w;
      weight[k] += w;
    }
  }
  const unit = (v: Float64Array) => {
    let s = 0;
    for (const x of v) s += x * x;
    s = Math.sqrt(s);
    if (s) for (let i = 0; i < 12; i++) v[i] /= s;
    return s > 0;
  };
  const hasT = treble.map(unit), hasB = bass.map(unit);
  return { n, treble, bass, hasT, hasB, weight };
}

/**
 * Line a score up with a recording of the same piece.
 * 1. Start and tempo: where the score's bass line and harmony, beat by beat, best
 *    match the recording's bass and treble chroma.
 * 2. Every score beat is then placed on the recording (dynamic programming over
 *    onsets + the same match), so a band without a click track that speeds up or
 *    slows down is followed.
 */
export function alignSongToRecording(song: Song, a: AudioAnalysis, rec: RecordingFeatures): AudioMap {
  const period = 60 / (song.bpm || 120);
  const prof = beatProfiles(song, period);
  const totalW = prof.weight.reduce((x, y) => x + y, 0) || 1;

  // The recording's beat, measured over 16 beats so a missed or extra beat doesn't count.
  const spans: number[] = [];
  for (let i = 0; i + 16 < a.beats.length; i++) spans.push((a.beats[i + 16] - a.beats[i]) / 16);
  spans.sort((x, y) => x - y);
  let step = spans.length ? spans[spans.length >> 1] : period;
  step *= [0.5, 1, 2].reduce((bm, mm) => (Math.abs(Math.log(step * mm / period)) < Math.abs(Math.log(step * bm / period)) ? mm : bm), 1);
  if (Math.abs(step / period - 1) > 0.15) step = period;

  // Chroma averaged over one beat, every 50 ms, unit length (treble, bass).
  const RES = 20;
  const { chroma } = rec;
  const cells = Math.ceil(a.duration * RES) + 1;
  const avg = (src: Float64Array[]) => {
    const out: Float64Array[] = [];
    let fi = 0;
    const half = step / 2;
    for (let c = 0; c < cells; c++) {
      const t = c / RES;
      const v = new Float64Array(12);
      while (fi < chroma.times.length && chroma.times[fi] < t - half) fi++;
      for (let j = fi; j < chroma.times.length && chroma.times[j] <= t + half; j++) for (let i = 0; i < 12; i++) v[i] += src[j][i];
      let s2 = 0;
      for (const x of v) s2 += x * x;
      s2 = Math.sqrt(s2);
      if (s2) for (let i = 0; i < 12; i++) v[i] /= s2;
      out.push(v);
    }
    return out;
  };
  const aT = avg(chroma.treble), aB = avg(chroma.bass);
  /** How well score beat k matches the recording around time t (its middle), 0…1.7. */
  const fitAt = (k: number, t: number) => {
    if (k >= prof.n) return 0;
    const c = Math.round(t * RES);
    if (c < 0 || c >= cells) return 0;
    let f = 0;
    if (prof.hasB[k]) { const p = prof.bass[k], q = aB[c]; let d = 0; for (let i = 0; i < 12; i++) d += p[i] * q[i]; f += d; }
    if (prof.hasT[k]) { const p = prof.treble[k], q = aT[c]; let d = 0; for (let i = 0; i < 12; i++) d += p[i] * q[i]; f += 0.7 * d; }
    return f;
  };
  const used: number[] = [];
  for (let k = 0; k < prof.n; k++) if (prof.weight[k] > 0) used.push(k);
  const score = (offset: number, r: number) => {
    let fit = 0, cover = 0;
    for (const k of used) {
      const t = offset + r * (k + 0.5) * period;
      if (t < 0 || t >= a.duration) continue;
      cover += prof.weight[k];
      fit += prof.weight[k] * fitAt(k, t);
    }
    return cover < totalW * 0.4 ? -1 : (fit / cover) * Math.sqrt(cover / totalW);
  };
  const r0 = step / period;
  const maxStart = Math.min(40, a.duration / 3);
  let best = { offset: 0, rate: r0, s: -1 };
  for (let r = r0 * 0.985; r <= r0 * 1.015 + 1e-9; r += r0 * 0.0025) {
    for (let o = -4; o <= maxStart + 1e-9; o += 0.08) {
      const v = score(o, r);
      if (v > best.s) best = { offset: o, rate: r, s: v };
    }
  }
  const c0 = best;
  for (let r = c0.rate - r0 * 0.0025; r <= c0.rate + r0 * 0.0025 + 1e-9; r += r0 * 0.0005) {
    for (let o = c0.offset - 0.1; o <= c0.offset + 0.1 + 1e-9; o += 0.02) {
      const v = score(o, r);
      if (v > best.s) best = { offset: o, rate: r, s: v };
    }
  }

  // Place every beat: on strong onsets, where the score matches, in steady steps.
  const { env, rate: fr } = rec;
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length || 1;
  let sd = 0;
  for (const v of env) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / (env.length || 1)) || 1;
  // An onset frame peaks a little before the note is heard (the analysis window runs ahead).
  const LAG = 0.08;
  const beatLen = best.rate * period;
  const W = Math.round(0.9 * fr);
  const n = prof.n + 1;
  const frames: Int32Array[] = [];
  const cost: Float64Array[] = [];
  const from: Int32Array[] = [];
  for (let k = 0; k < n; k++) {
    const c = Math.round((best.offset + beatLen * k - LAG) * fr);
    const fs = new Int32Array(2 * W + 1);
    const cs = new Float64Array(2 * W + 1);
    const back = new Int32Array(2 * W + 1);
    for (let d = -W; d <= W; d++) {
      const f = c + d;
      fs[d + W] = f;
      const o = f >= 0 && f < env.length ? Math.max(env[Math.max(0, f - 1)], env[f], env[Math.min(env.length - 1, f + 1)]) : mean;
      // Stay near the overall fit unless the music clearly says otherwise.
      const local = Math.min(3, (o - mean) / sd) + 4 * fitAt(k, f / fr + LAG + beatLen / 2) - 2 * (d / fr) ** 2;
      if (k === 0) { cs[d + W] = local; back[d + W] = -1; continue; }
      let bestV = -Infinity, bestJ = 0;
      const pf = frames[k - 1], pc = cost[k - 1];
      for (let j = 0; j < pf.length; j++) {
        const gap = (f - pf[j]) / fr;
        if (gap <= beatLen * 0.8 || gap >= beatLen * 1.25) continue;
        // Tempo changes slowly: a sudden jump onto off-beat strums costs more than it gains.
        const v = pc[j] - 2000 * Math.log(gap / beatLen) ** 2;
        if (v > bestV) { bestV = v; bestJ = j; }
      }
      cs[d + W] = bestV + local;
      back[d + W] = bestJ;
    }
    frames.push(fs); cost.push(cs); from.push(back);
  }
  let j = 0;
  const last = cost[n - 1];
  for (let i = 1; i < last.length; i++) if (last[i] > last[j]) j = i;
  const ys = new Array<number>(n);
  for (let k = n - 1; k >= 0; k--) { ys[k] = frames[k][j] / fr + LAG; j = Math.max(0, from[k][j]); }
  // Smooth the onset jitter over a couple of bars.
  const sm = ys.map((_, k) => {
    const a2 = Math.max(0, k - 4), z = Math.min(n - 1, k + 4);
    let sx = 0, sy = 0, sxy = 0, sxx = 0, c2 = 0;
    for (let i = a2; i <= z; i++) { sx += i; sy += ys[i]; sxy += i * ys[i]; sxx += i * i; c2++; }
    const slope = (c2 * sxy - sx * sy) / (c2 * sxx - sx * sx || 1);
    return (sy - slope * sx) / c2 + slope * k;
  });
  const rate = (sm[n - 1] - sm[0]) / ((n - 1) * period);
  return { offset: 0, rate: Math.round(rate * 10000) / 10000, period, beats: sm.map((v) => Math.round(v * 1000) / 1000) };
}
