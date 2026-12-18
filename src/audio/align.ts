import type { AudioAnalysis } from './analyze';
import type { Song } from '../songs/types';

/**
 * Where a score sits in a recording. With `beats` (the recording time of each
 * score beat, `period` apart in the score) the recording may speed up and slow
 * down; otherwise recording time = offset + rate × song time. `offset` is also
 * the listener's own nudge on top of the beat map.
 */
export interface AudioMap { offset: number; rate: number; beats?: number[]; period?: number }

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

/** Pitch-class weight of the song, beat by beat. */
function beatProfiles(song: Song, period: number): number[][] {
  const n = Math.max(1, Math.ceil(song.duration / period));
  const prof = Array.from({ length: n }, () => new Array<number>(12).fill(0));
  for (const note of song.notes) {
    const a = note.time, b = note.time + Math.max(note.duration, 0.05);
    for (let k = Math.max(0, Math.floor(a / period)); k < n && k * period < b; k++) {
      const w = Math.min(b, (k + 1) * period) - Math.max(a, k * period);
      // Low notes say more about the harmony.
      if (w > 0) prof[k][note.pitch % 12] += w * (note.pitch < 55 ? 1.5 : 1);
    }
  }
  return prof;
}

/**
 * Line a score up with a recording of the same piece. First a search over start
 * and tempo for where the score's notes best fit the chords heard (beat trackers
 * slip a beat now and then, so beat numbers can't be trusted over a whole song);
 * then, given the recording's onset envelope, every score beat is placed on it
 * (dynamic programming), so a band that speeds up or slows down is followed.
 */
export function alignSongToRecording(song: Song, a: AudioAnalysis, onsets?: { env: Float64Array; rate: number }): AudioMap {
  const period = 60 / (song.bpm || 120);
  const prof = beatProfiles(song, period);
  const used = prof.map((p) => p.reduce((x, y) => x + y, 0));
  const total = used.reduce((x, y) => x + y, 0) || 1;
  // Chord tones heard, as bit masks every 50 ms.
  const RES = 20;
  const masks = new Uint16Array(Math.ceil(a.duration * RES) + 1);
  for (const c of a.chords) {
    if (c.quality === 'N') continue;
    const m = (1 << c.root) | (1 << ((c.root + (c.quality === 'min' ? 3 : 4)) % 12)) | (1 << ((c.root + 7) % 12));
    for (let i = Math.max(0, Math.floor(c.time * RES)); i < Math.min(masks.length, Math.ceil(c.end * RES)); i++) masks[i] = m;
  }
  const beatsUsed: number[] = [];
  for (let k = 0; k < prof.length; k++) if (used[k]) beatsUsed.push(k);
  const score = (offset: number, rate: number) => {
    let fit = 0, cover = 0;
    for (const k of beatsUsed) {
      // Middle of the beat, clear of chord changes on the beat.
      const i = Math.round((offset + rate * (k + 0.5) * period) * RES);
      if (i < 0 || i >= masks.length) continue;
      const m = masks[i];
      if (!m) continue;
      cover += used[k];
      const p = prof[k];
      for (let pc = 0; pc < 12; pc++) if (m & (1 << pc)) fit += p[pc];
    }
    return cover < total * 0.4 ? -1 : (fit / cover) * Math.sqrt(cover / total);
  };
  const maxStart = Math.min(40, a.duration / 3);
  const grid: { offset: number; rate: number; s: number }[] = [];
  for (let r = 0.95; r <= 1.05 + 1e-9; r += 0.004) {
    for (let o = -4; o <= maxStart + 1e-9; o += 0.1) grid.push({ offset: o, rate: r, s: score(o, r) });
  }
  const top = Math.max(...grid.map((g) => g.s));
  // Repeating progressions fit at several starts: take the earliest that's about as good.
  const good = grid.filter((g) => g.s >= top * 0.99);
  const first = good.reduce((p, g) => (g.offset < p.offset ? g : p));
  // A whole range of starts fits about equally (a beat's worth): take its middle.
  const centre = (gs: typeof grid) => {
    const bestS = Math.max(...gs.map((g) => g.s));
    const top2 = gs.filter((g) => g.s >= bestS * 0.995);
    return { offset: top2.reduce((x, g) => x + g.offset, 0) / top2.length, rate: top2.reduce((x, g) => x + g.rate, 0) / top2.length, s: bestS };
  };
  let best = centre(good.filter((g) => g.offset < first.offset + period && Math.abs(g.rate - first.rate) <= 0.0081));
  const fine: typeof grid = [];
  for (let r = best.rate - 0.004; r <= best.rate + 0.004 + 1e-9; r += 0.0005) {
    for (let o = best.offset - 0.4; o <= best.offset + 0.4 + 1e-9; o += 0.02) fine.push({ offset: o, rate: r, s: score(o, r) });
  }
  best = centre(fine);

  if (!onsets) return { offset: Math.round(best.offset * 1000) / 1000, rate: Math.round(best.rate * 10000) / 10000 };

  // Then place every score beat on the recording: on strong onsets, where the score's
  // notes fit the chords, with steady steps from beat to beat (the band may still drift).
  const { env, rate: fr } = onsets;
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length || 1;
  let sd = 0;
  for (const v of env) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / (env.length || 1)) || 1;
  // The recording's own beat, measured over 16 beats so a missed or extra beat doesn't count.
  const spans: number[] = [];
  for (let i = 0; i + 16 < a.beats.length; i++) spans.push((a.beats[i + 16] - a.beats[i]) / 16);
  spans.sort((x, y) => x - y);
  const guess = best.rate * period;
  let step = spans.length ? spans[spans.length >> 1] : guess;
  step *= [0.5, 1, 2].reduce((bm, mm) => (Math.abs(Math.log(step * mm / guess)) < Math.abs(Math.log(step * bm / guess)) ? mm : bm), 1);
  if (Math.abs(step / guess - 1) > 0.06) step = guess;
  const W = Math.round(1.0 * fr);
  const n = prof.length + 1;
  const frames: Int32Array[] = [];
  const cost: Float64Array[] = [];
  const from: Int32Array[] = [];
  const fitAt = (k: number, t: number) => {
    if (k >= prof.length || !used[k]) return 0;
    const i = Math.round((t + step / 2) * RES);
    const m = i >= 0 && i < masks.length ? masks[i] : 0;
    if (!m) return 0;
    let f2 = 0;
    for (let pc = 0; pc < 12; pc++) if (m & (1 << pc)) f2 += prof[k][pc];
    return f2 / used[k];
  };
  for (let k = 0; k < n; k++) {
    const c0 = Math.round((best.offset + step * k - 0.08) * fr);
    const fs = new Int32Array(2 * W + 1);
    const cs = new Float64Array(2 * W + 1);
    const back = new Int32Array(2 * W + 1);
    for (let d = -W; d <= W; d++) {
      const f = c0 + d;
      fs[d + W] = f;
      const o = f >= 0 && f < env.length ? Math.max(env[Math.max(0, f - 1)], env[f], env[Math.min(env.length - 1, f + 1)]) : mean;
      const local = (o - mean) / sd + 1.5 * fitAt(k, f / fr);
      if (k === 0) { cs[d + W] = local; back[d + W] = -1; continue; }
      let bestV = -Infinity, bestJ = 0;
      const pf = frames[k - 1], pc = cost[k - 1];
      for (let j = 0; j < pf.length; j++) {
        const gap = (f - pf[j]) / fr;
        if (gap <= step * 0.6 || gap >= step * 1.5) continue;
        const v = pc[j] - 60 * Math.log(gap / step) ** 2;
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
  // An onset frame peaks a little before the note is heard (the analysis window runs ahead).
  const LAG = 0.08;
  for (let k = n - 1; k >= 0; k--) { ys[k] = frames[k][j] / fr + LAG; j = from[k][j]; if (j < 0) j = 0; }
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
