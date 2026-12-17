/**
 * Offline analysis of a recording (mp3, wav…): tempo, beats, bars, key and chords.
 * Pure functions on a mono signal, so it runs in a worker and in tests.
 *
 * Pipeline: spectral-flux onsets → tempo by autocorrelation → beat tracking by
 * dynamic programming (Ellis 2007) → beat-synchronous chroma → 24 major/minor
 * chord templates + "no chord", smoothed with Viterbi; changes are cheaper on
 * bar lines (found from where the chords change most often).
 */

export type Quality = 'maj' | 'min' | 'N';
export interface ChordSeg {
  time: number; end: number; root: number; quality: Quality;
  /** Pitch class the bass plays most under this chord (for inversions, "C/E"). */
  bass?: number;
}
/** Bump when the analysis gains fields: older stored songs are analysed again. */
export const ANALYSIS_VERSION = 2;
export interface AudioAnalysis {
  version?: number;
  /** Per beat: loudness 0 (quiet) … 1 (loudest part of the song). */
  loud?: number[];
  /** Per beat: onset strength on the 4 sixteenths and on the 2 inner triplet positions [16ths 0..3, trip 1, trip 2]. */
  groove?: number[][];
  /** Beats divided in two (straight eighths) or in three (triplet / 6/8 feel). */
  feel?: 'straight' | 'triplet';
  duration: number;
  bpm: number;
  /** Beat times (s). */
  beats: number[];
  beatsPerBar: number;
  /** Index in `beats` of the first downbeat. */
  downbeat: number;
  key: { root: number; minor: boolean };
  chords: ChordSeg[];
}

/* ---------- FFT ---------- */

class FFT {
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  constructor(readonly n: number) {
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  }
  /** Magnitudes of bins 0..n/2 of a real frame. */
  mag(frame: Float64Array, out: Float64Array) {
    const n = this.n;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[this.rev[i]] = frame[i];
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let j = 0; j < half; j++) {
          const c = this.cos[j * step];
          const si = this.sin[j * step];
          const a = s + j;
          const b = a + half;
          const tr = re[b] * c - im[b] * si;
          const ti = re[b] * si + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
    for (let k = 0; k <= n / 2; k++) out[k] = Math.hypot(re[k], im[k]);
  }
}

function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/** Short-time magnitude spectra. */
function stft(x: Float32Array, n: number, hop: number, each: (mag: Float64Array, frame: number) => void) {
  const fft = new FFT(n);
  const w = hann(n);
  const frame = new Float64Array(n);
  const mag = new Float64Array(n / 2 + 1);
  const frames = Math.max(1, Math.floor((x.length - n) / hop) + 1);
  for (let f = 0; f < frames; f++) {
    const off = f * hop;
    for (let i = 0; i < n; i++) frame[i] = (x[off + i] ?? 0) * w[i];
    fft.mag(frame, mag);
    each(mag, f);
  }
  return frames;
}

/* ---------- onsets, tempo, beats ---------- */

export function onsetEnvelope(x: Float32Array, sr: number, maxHz = 5000): { env: Float64Array; rate: number } {
  const n = 1024;
  const hop = 256;
  let prev: Float64Array | null = null;
  const vals: number[] = [];
  const kMax = Math.min(n / 2, Math.round((maxHz * n) / sr));
  stft(x, n, hop, (mag) => {
    const cur = new Float64Array(kMax);
    for (let k = 1; k < kMax; k++) cur[k] = Math.log(1 + 1000 * mag[k]);
    let s = 0;
    if (prev) for (let k = 1; k < kMax; k++) { const d = cur[k] - prev[k]; if (d > 0) s += d; }
    vals.push(s);
    prev = cur;
  });
  const env = Float64Array.from(vals);
  // Remove the slowly varying part (≈ 1 s) and keep positive bumps.
  const rate = sr / hop;
  const win = Math.round(rate / 2);
  const out = new Float64Array(env.length);
  let acc = 0;
  for (let i = 0; i < env.length + win; i++) {
    if (i < env.length) acc += env[i];
    if (i - 2 * win - 1 >= 0) acc -= env[i - 2 * win - 1];
    const c = i - win;
    if (c >= 0 && c < env.length) {
      const lo = Math.max(0, c - win);
      const hi = Math.min(env.length - 1, c + win);
      out[c] = Math.max(0, env[c] - acc / (hi - lo + 1));
    }
  }
  const sd = Math.sqrt(out.reduce((a, v) => a + v * v, 0) / Math.max(1, out.length)) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= sd;
  return { env: out, rate };
}

/** Beat period in onset frames (60–200 BPM, gently preferring ~110 BPM). */
export function estimatePeriod(raw0: Float64Array, rate: number): number {
  // Blur a little so periods that fall between two frames still line up.
  const K = [1, 3, 4, 3, 1];
  const env = new Float64Array(raw0.length);
  for (let i = 0; i < raw0.length; i++) { let s = 0; for (let k = -2; k <= 2; k++) s += (raw0[i + k] ?? 0) * K[k + 2]; env[i] = s / 12; }
  const lo = Math.floor((60 / 200) * rate);
  const hi = Math.ceil((60 / 60) * rate);
  const ac = (lag: number) => { let s = 0; for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag]; return s / (env.length - lag); };
  let best = lo;
  let bestScore = -Infinity;
  const raw: number[] = [];
  for (let lag = lo; lag <= hi; lag++) raw[lag] = ac(lag);
  for (let lag = lo; lag <= hi; lag++) {
    const bpm = (60 * rate) / lag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);
    // Reward periods whose multiples also line up (the bar and half bar).
    const sc = (raw[lag] + 0.5 * (raw[2 * lag] ?? ac(2 * lag)) + 0.25 * (raw[4 * lag] ?? ac(4 * lag))) * prior;
    if (sc > bestScore) { bestScore = sc; best = lag; }
  }
  // Parabolic refinement.
  const a = raw[best - 1];
  const b = raw[best];
  const c = raw[best + 1];
  if (a != null && c != null && a - 2 * b + c < 0) return best + (0.5 * (a - c)) / (a - 2 * b + c);
  return best;
}

/**
 * Is the real beat 1.5× or 0.75× the period found, with the beat divided in three?
 * On the right grid the strongest hits (kick) land on the beats, the thirds are busy and the half is not.
 */
export function tripletPeriod(env: Float64Array, rate: number, period: number, low: Float64Array = env): number | null {
  const at = (e: Float64Array, f: number) => { const i = Math.round(f); return Math.max(e[i - 1] ?? 0, e[i] ?? 0, e[i + 1] ?? 0); };
  const grid = (e: Float64Array, q: number, ph: number) => { let s = 0, n = 0; for (let f = ph; f < e.length; f += q) { s += at(e, f); n++; } return n ? s / n : 0; };
  // Accents from the low end (kick, bass) decide where the beat is.
  const best = (q: number) => { let bp = 0, bv = -1; for (let ph = 0; ph < q; ph++) { const v = grid(low, q, ph); if (v > bv) { bv = v; bp = ph; } } return { ph: bp, v: bv }; };
  const base = best(period).v;
  for (const q of [period * 1.5, period * 0.75]) {
    const bpm = (60 * rate) / q;
    if (bpm < 45 || bpm > 140) continue;
    const { ph, v } = best(q);
    const beat = grid(env, q, ph);
    const thirds = (grid(env, q, ph + q / 3) + grid(env, q, ph + (2 * q) / 3)) / 2;
    const half = grid(env, q, ph + q / 2);
    if (v > 1.15 * base && thirds > 0.4 * beat && half < 0.6 * thirds) return q;
  }
  return null;
}

/** Beat frames by dynamic programming: strong onsets, steady spacing. */
export function trackBeats(env: Float64Array, period: number, tightness = 100): number[] {
  const n = env.length;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const pLo = Math.round(period / 2);
  const pHi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = 0;
    let arg = -1;
    for (let prev = t - pHi; prev <= t - pLo; prev++) {
      if (prev < 0) continue;
      const d = Math.log((t - prev) / period);
      const v = score[prev] - tightness * d * d;
      if (arg < 0 || v > best) { best = v; arg = prev; }
    }
    score[t] = env[t] + (arg >= 0 ? best : 0);
    back[t] = arg;
  }
  // End on the best-scoring frame in the last period.
  let end = n - 1;
  for (let t = Math.max(0, n - Math.round(period)); t < n; t++) if (score[t] > score[end]) end = t;
  const beats: number[] = [];
  for (let t = end; t >= 0; t = back[t]) { beats.push(t); if (back[t] < 0) break; }
  beats.reverse();
  // Fill the start back to the beginning at the same pace.
  while (beats.length && beats[0] - period > 0) beats.unshift(Math.round(beats[0] - period));
  return beats;
}

/* ---------- chroma ---------- */

export interface Chroma { treble: Float64Array[]; bass: Float64Array[]; times: number[]; energy: number[] }

export function chromagram(x: Float32Array, sr: number): Chroma {
  const n = 4096;
  const hop = 1024;
  const treble: Float64Array[] = [];
  const bass: Float64Array[] = [];
  const times: number[] = [];
  const energy: number[] = [];
  // Semitone spectrum, MIDI 31 (G1) … 96 (C7): each pitch takes its strongest bin.
  const P0 = 31;
  const P1 = 96;
  const bins: { k: number; p: number }[] = [];
  for (let k = 1; k <= n / 2; k++) {
    const f = (k * sr) / n;
    const p = 69 + 12 * Math.log2(f / 440);
    const near = Math.round(p);
    if (near < P0 || near > P1 || Math.abs(p - near) > 0.4) continue;
    bins.push({ k, p: near });
  }
  const H = [[12, 0.9], [19, 0.7], [24, 0.55], [28, 0.45], [31, 0.35]] as const;
  stft(x, n, hop, (mag, f) => {
    const S = new Float64Array(P1 + 1);
    let e = 0;
    for (const b of bins) { const m = mag[b.k]; if (m > S[b.p]) S[b.p] = m; e += m * m; }
    // Remove the overtones of lower notes (octave, twelfth…), so a D's A doesn't make an A minor.
    for (let p = P0; p <= P1; p++) {
      if (!S[p]) continue;
      for (const [d, w] of H) if (p + d <= P1) S[p + d] = Math.max(0, S[p + d] - w * S[p]);
    }
    const c = new Float64Array(12);
    const b = new Float64Array(12);
    for (let p = P0; p <= P1; p++) {
      const v = Math.sqrt(S[p]);
      if (p < 55) b[p % 12] += v;
      if (p >= 43) c[p % 12] += v;
    }
    treble.push(c);
    bass.push(b);
    times.push((f * hop + n / 2) / sr);
    energy.push(e);
  });
  return { treble, bass, times, energy };
}

/* ---------- chords ---------- */

const TEMPLATES: { root: number; quality: Quality; t: Float64Array }[] = [];
for (let root = 0; root < 12; root++) {
  for (const quality of ['maj', 'min'] as const) {
    const t = new Float64Array(12);
    const third = quality === 'maj' ? 4 : 3;
    t[root] = 1; t[(root + third) % 12] = 0.9; t[(root + 7) % 12] = 0.9;
    TEMPLATES.push({ root, quality, t });
  }
}

const norm = (v: Float64Array) => {
  let s = 0;
  for (const x of v) s += x * x;
  s = Math.sqrt(s);
  return s ? v.map((x) => x / s) : v;
};

function cosine(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < 12; i++) s += a[i] * b[i];
  return s;
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function keyFromChroma(total: Float64Array): { root: number; minor: boolean } {
  const corr = (a: ArrayLike<number>, b: number[]) => {
    const ma = Array.from(a).reduce((x, y) => x + y, 0) / 12;
    const mb = b.reduce((x, y) => x + y, 0) / 12;
    let nn = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { nn += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? nn / Math.sqrt(da * db) : 0;
  };
  let best = { root: 0, minor: false, r: -Infinity };
  for (let root = 0; root < 12; root++) {
    const rot = (p: number[]) => p.map((_, i) => p[(i - root + 12) % 12]);
    const rM = corr(total, rot(MAJOR));
    const rm = corr(total, rot(MINOR));
    if (rM > best.r) best = { root, minor: false, r: rM };
    if (rm > best.r) best = { root, minor: true, r: rm };
  }
  return { root: best.root, minor: best.minor };
}

/** Chords that belong to the key (I ii iii IV V vi, and the same for the relative minor). */
function diatonic(key: { root: number; minor: boolean }): Set<string> {
  const major = key.minor ? (key.root + 3) % 12 : key.root;
  const set = new Set<string>();
  [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min']].forEach(([d, q]) => set.add(`${(major + (d as number)) % 12}${q}`));
  if (key.minor) set.add(`${(key.root + 7) % 12}maj`); // harmonic-minor V
  return set;
}

/**
 * Viterbi over beats: state 0 = no chord, 1..24 = templates.
 * `changeCost(i)` is the price of changing chord at beat i.
 */
function decode(obs: number[][], changeCost: (i: number) => number): number[] {
  const S = obs[0]?.length ?? 0;
  const n = obs.length;
  if (!n) return [];
  let score = obs[0].slice();
  const back: Int32Array[] = [];
  for (let i = 1; i < n; i++) {
    let bestPrev = 0;
    for (let s = 1; s < S; s++) if (score[s] > score[bestPrev]) bestPrev = s;
    const cost = changeCost(i);
    const bp = new Int32Array(S);
    const next = new Array<number>(S);
    for (let s = 0; s < S; s++) {
      const stay = score[s];
      const move = score[bestPrev] - cost;
      if (stay >= move || bestPrev === s) { next[s] = stay + obs[i][s]; bp[s] = s; } else { next[s] = move + obs[i][s]; bp[s] = bestPrev; }
    }
    back.push(bp);
    score = next;
  }
  let s = 0;
  for (let k = 1; k < S; k++) if (score[k] > score[s]) s = k;
  const path = new Array<number>(n);
  path[n - 1] = s;
  for (let i = n - 1; i > 0; i--) { s = back[i - 1][s]; path[i - 1] = s; }
  return path;
}

export function analyzeSignal(x: Float32Array, sr: number): AudioAnalysis {
  const duration = x.length / sr;
  const { env, rate } = onsetEnvelope(x, sr);
  let period = estimatePeriod(env, rate);
  // A triplet feel (12/8 ballads…) is easily heard 1.5× too fast or 0.75× too slow.
  const tri = tripletPeriod(env, rate, period, onsetEnvelope(x, sr, 200).env);
  if (tri) period = tri;
  let beats = trackBeats(env, period).map((f) => (f * 256 + 512) / sr);
  if (beats.length < 4) {
    const p = period / rate;
    beats = Array.from({ length: Math.max(1, Math.floor(duration / p)) }, (_, i) => i * p);
  }
  const bpm = Math.round((60 * rate) / period);

  // Beat-synchronous chroma.
  const ch = chromagram(x, sr);
  const maxE = Math.max(1e-12, ...ch.energy);
  const edges = [...beats, duration];
  const segs: { treble: Float64Array; bass: Float64Array; e: number }[] = [];
  let f = 0;
  for (let i = 0; i < beats.length; i++) {
    const t0 = edges[i];
    const t1 = edges[i + 1];
    const tr = new Float64Array(12);
    const ba = new Float64Array(12);
    let e = 0;
    let cnt = 0;
    while (f < ch.times.length && ch.times[f] < t0) f++;
    for (let g = f; g < ch.times.length && ch.times[g] < t1; g++) {
      for (let k = 0; k < 12; k++) { tr[k] += ch.treble[g][k]; ba[k] += ch.bass[g][k]; }
      e += ch.energy[g];
      cnt++;
    }
    segs.push({ treble: tr, bass: ba, e: cnt ? e / cnt / maxE : 0 });
  }
  const total = new Float64Array(12);
  for (const s of segs) for (let k = 0; k < 12; k++) total[k] += s.treble[k] + 0.5 * s.bass[k];
  const key = keyFromChroma(total);
  const inKey = diatonic(key);

  // Observation scores per beat.
  const obs = segs.map((s) => {
    const tr = norm(s.treble.map((v, _k, a) => Math.max(0, v - 0.6 * Math.min(...a))) as Float64Array);
    const ba = norm(s.bass);
    const silent = s.e < 0.0004;
    const row = [silent ? 1 : 0.35];
    for (const tp of TEMPLATES) {
      // The bass usually plays the root; the third or fifth means an inversion (C/E), still this chord.
      const th = (tp.root + (tp.quality === 'min' ? 3 : 4)) % 12;
      let v = cosine(tr, norm(tp.t)) + 0.22 * ba[tp.root] + 0.14 * Math.max(ba[th], ba[(tp.root + 7) % 12]);
      if (inKey.has(`${tp.root}${tp.quality}`)) v += 0.06;
      row.push(silent ? 0 : v);
    }
    return row;
  });

  const decodeWith = (bpb: number, phase: number, pen: number) =>
    decode(obs, (i) => ((i - phase) % bpb === 0 ? pen * 0.25 : (i - phase) % (bpb / 2) === 0 && bpb % 2 === 0 ? pen * 0.6 : pen * 1.6));

  // Bars: where do chord changes fall most often?
  const first = decode(obs, () => 0.45);
  let bestBar = { bpb: 4, phase: 0, share: -1 };
  for (const bpb of [4, 3]) {
    const hits = new Array(bpb).fill(0);
    let changes = 0;
    for (let i = 1; i < first.length; i++) if (first[i] !== first[i - 1]) { hits[i % bpb]++; changes++; }
    const top = Math.max(...hits);
    const share = changes ? top / changes : 0;
    // 3/4 must be clearly better: 4/4 is far more common.
    const adj = bpb === 3 ? share - 0.12 : share;
    if (adj > bestBar.share) bestBar = { bpb, phase: hits.indexOf(top), share: adj };
  }
  const path = decodeWith(bestBar.bpb, bestBar.phase, 0.5);

  const chords: ChordSeg[] = [];
  for (let i = 0; i < path.length; i++) {
    const st = path[i];
    const tp = st ? TEMPLATES[st - 1] : null;
    const root = tp ? tp.root : 0;
    const quality: Quality = tp ? tp.quality : 'N';
    const last = chords[chords.length - 1];
    if (last && last.root === root && last.quality === quality) last.end = edges[i + 1];
    else chords.push({ time: edges[i], end: edges[i + 1], root, quality });
  }
  if (chords.length) chords[0].time = 0;

  // Bass note under each chord (an inversion only when the bass clearly sits on the third or fifth).
  for (const c of chords) {
    if (c.quality === 'N') continue;
    const acc = new Float64Array(12);
    for (let i = 0; i < segs.length; i++) if (edges[i] >= c.time - 0.01 && edges[i] < c.end - 0.01) for (let k = 0; k < 12; k++) acc[k] += segs[i].bass[k];
    let top = 0;
    for (let k = 1; k < 12; k++) if (acc[k] > acc[top]) top = k;
    const third = (c.root + (c.quality === 'min' ? 3 : 4)) % 12;
    const fifth = (c.root + 7) % 12;
    if ((top === third || top === fifth) && acc[top] > 1.3 * acc[c.root]) c.bass = top;
  }

  // Loudness per beat, in dB, mapped to 0..1 over the song's top 24 dB.
  const db = segs.map((s) => 10 * Math.log10(Math.max(1e-9, s.e)));
  const loud = db.map((d) => Math.round(Math.max(0, Math.min(1, (d + 24) / 24)) * 100) / 100);

  // Where the band accents inside each beat.
  const groove = beats.map((b, i) => {
    const len = (edges[i + 1] ?? b) - b;
    const at = (frac: number) => {
      const fr = Math.round(((b + frac * len) * sr - 512) / 256);
      let m = 0;
      for (let d = -1; d <= 1; d++) m = Math.max(m, env[fr + d] ?? 0);
      return Math.round(m * 100) / 100;
    };
    return [at(0), at(0.25), at(0.5), at(0.75), at(1 / 3), at(2 / 3)];
  });
  const mean = (k: number) => groove.reduce((a, g) => a + g[k], 0) / Math.max(1, groove.length);
  const feel: 'straight' | 'triplet' = tri || (mean(4) + mean(5)) / 2 > 1.25 * Math.max(mean(2), (mean(1) + mean(3)) / 2) ? 'triplet' : 'straight';

  return {
    version: ANALYSIS_VERSION, duration, bpm, beats, beatsPerBar: bestBar.bpb, downbeat: bestBar.phase,
    key: relativeKey(key, chords), chords, loud, groove, feel,
  };
}

/**
 * Major or its relative minor share the same notes: pick the one whose tonic chord
 * sounds longer, counting the first and last chords extra (songs start and end home).
 */
function relativeKey(key: { root: number; minor: boolean }, chords: ChordSeg[]): { root: number; minor: boolean } {
  const major = key.minor ? (key.root + 3) % 12 : key.root;
  const minor = (major + 9) % 12;
  const real = chords.filter((c) => c.quality !== 'N');
  const weight = (root: number, q: Quality) => {
    let w = 0;
    for (const c of real) if (c.root === root && c.quality === q) w += c.end - c.time;
    const total = real.reduce((a, c) => a + c.end - c.time, 0) || 1;
    w /= total;
    if (real[0]?.root === root && real[0].quality === q) w += 0.15;
    const last = real[real.length - 1];
    if (last?.root === root && last.quality === q) w += 0.15;
    return w;
  };
  const wMaj = weight(major, 'maj');
  const wMin = weight(minor, 'min');
  if (wMaj === wMin) return key;
  return wMin > wMaj ? { root: minor, minor: true } : { root: major, minor: false };
}
