/**
 * Microphone note detector, independent of Web Audio so it can be tested
 * offline. Feed contiguous audio with push(); it returns note events.
 *
 * Pipeline
 *  1. Onsets: spectral flux on 2048-sample frames every 256 samples, with a
 *     noise-aware log compression and an adaptive (median) threshold, so a
 *     new note is found even while others ring (legato, pedal).
 *  2. Per onset, two analyses on windows that START at the onset (so the new
 *     sound is not hidden by the window's taper):
 *       A1 ~85 ms (4096 samples, zero-padded) -> fast answer;
 *       A2 ~170 ms (8192 samples) -> better low-note resolution, catches the
 *       second hand when hands are not perfectly together.
 *     The spectrum of what was already ringing before the onset and the
 *     room-noise spectrum are subtracted first.
 *  3. Pitch decision: guided (we know the expected notes) or blind, both with
 *     spectral smoothness so octaves (C3 + C4) are separable.
 */
import { magnitudeSpectrum } from './fft';
import {
  cloneSpectrum, isPartialOf, MAX_P, MIN_P, partialAmps, partialCount, partialFreq, peakNear, saliences, smoothAmps,
  strength, subtractNote, type Spectrum,
} from './harmonics';

export interface AnalyzerOptions {
  sampleRate: number;
  mode: 'mono' | 'poly';
  /** 0.5 strict … 2 sensitive */
  sensitivity: number;
  expected?: () => number[];
  ignore?: () => Set<number>;
}

export interface NoteEvent {
  type: 'on' | 'off';
  pitch: number;
  velocity: number;
  /** Sample index (since start) at which the note began. */
  sample: number;
}

const HOP = 256;
const FLUX_N = 2048;
const BUF = 1 << 15;

interface Pending {
  onset: number;
  stage: number;
  emitted: Set<number>;
  peakRms: number;
  /** Expectations captured at the first analysis: they must not change
   *  between the two analyses of the same attack (the song may advance). */
  expected?: number[];
}

export class MicAnalyzer {
  opts: AnalyzerOptions;
  total = 0; // samples received
  private buf = new Float32Array(BUF);
  private sinceHop = 0;
  private prevLog: Float32Array | null = null;
  private fluxHist: number[] = [];
  private f1 = 0; // flux at previous hop
  private f2 = 0; // flux two hops ago
  private lastOnset = -1e9;
  private pending: Pending | null = null;
  private held = new Set<number>();
  private heldPeak = 0;
  private quietHops = 0;
  // Calibration (room noise).
  private calibHops = 0;
  private calibTarget = 0;
  private calibFlux: number[] = [];
  private calibRms: number[] = [];
  private noise2048: Float32Array | null = null;
  private noise4096: Float32Array | null = null;
  private noise8192: Float32Array | null = null;
  private noiseCount = 0;
  noiseRms = 0.0008;
  fluxFloor = 0;
  /** Debug info for the UI / tests. */
  lastDecision: { stage: number; notes: number[] } | null = null;

  constructor(opts: AnalyzerOptions) {
    this.opts = opts;
  }

  get calibrating() {
    return this.calibHops < this.calibTarget;
  }

  /** Measure room noise for the next `seconds` (stay quiet). */
  calibrate(seconds = 1.2) {
    this.calibHops = 0;
    this.calibTarget = Math.round((seconds * this.opts.sampleRate) / HOP);
    this.calibFlux = [];
    this.calibRms = [];
    this.noise2048 = this.noise4096 = this.noise8192 = null;
    this.noiseCount = 0;
  }

  private gate() {
    return Math.max(0.0004, this.noiseRms * 2.5) / this.opts.sensitivity;
  }

  /** Copy of the last `n` samples ending `ago` samples before now. */
  private window(n: number, endSample: number): Float32Array {
    const out = new Float32Array(n);
    const start = endSample - n;
    for (let i = 0; i < n; i++) {
      const s = start + i;
      if (s < 0 || s < this.total - BUF) continue;
      out[i] = this.buf[s & (BUF - 1)];
    }
    return out;
  }

  private rms(n: number, end = this.total) {
    const w = this.window(n, end);
    let s = 0;
    for (let i = 0; i < n; i++) s += w[i] * w[i];
    return Math.sqrt(s / n);
  }

  push(chunk: Float32Array): NoteEvent[] {
    const events: NoteEvent[] = [];
    for (let i = 0; i < chunk.length; i++) {
      this.buf[this.total & (BUF - 1)] = chunk[i];
      this.total++;
      if (++this.sinceHop >= HOP) {
        this.sinceHop = 0;
        this.hop(events);
      }
    }
    return events;
  }

  private hop(events: NoteEvent[]) {
    const sr = this.opts.sampleRate;
    const frame = this.window(FLUX_N, this.total);
    const mag = magnitudeSpectrum(frame);
    const rms = this.rms(512);

    const calibrating = this.calibrating;
    if (calibrating) {
      this.calibHops++;
      this.calibRms.push(rms);
      this.accumulateNoise(mag);
    }

    // Noise-aware log compression -> spectral flux.
    const maxBin = Math.min(mag.length - 1, Math.floor((6000 * FLUX_N) / sr));
    const floor = this.noise2048;
    const lg = new Float32Array(maxBin + 1);
    for (let k = 2; k <= maxBin; k++) lg[k] = Math.log(1 + mag[k] / ((floor ? floor[k] * 3 : 0) + 1e-5));
    let flux = 0;
    if (this.prevLog) for (let k = 2; k <= maxBin; k++) { const d = lg[k] - this.prevLog[k]; if (d > 0) flux += d; }
    this.prevLog = lg;

    if (calibrating) {
      this.calibFlux.push(flux);
      if (!this.calibrating) this.finishCalibration();
      return;
    }

    this.fluxHist.push(flux);
    if (this.fluxHist.length > 40) this.fluxHist.shift();
    const sorted = [...this.fluxHist].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const thr = Math.max(this.fluxFloor, median * 2.2 + 4) / Math.sqrt(this.opts.sensitivity);

    // Peak picking on the previous hop.
    const isPeak = this.f1 > thr && this.f1 >= flux && this.f1 >= this.f2;
    const refractory = this.total - this.lastOnset > 0.06 * sr;
    if (isPeak && refractory && Math.max(rms, this.rms(1024)) > this.gate()) {
      const onset = this.total - HOP - Math.floor(HOP / 2);
      this.lastOnset = onset;
      this.releaseAll(events, onset);
      this.pending = { onset, stage: 0, emitted: new Set(), peakRms: rms };
    }
    this.f2 = this.f1;
    this.f1 = flux;

    const p = this.pending;
    if (p) {
      p.peakRms = Math.max(p.peakRms, rms);
      const since = this.total - p.onset;
      if (p.stage === 0 && since >= 4096) {
        p.stage = 1;
        this.analysePoly(p, 4096, events);
      } else if (p.stage === 1 && since >= 8192) {
        p.stage = 2;
        this.analysePoly(p, 8192, events);
        this.pending = null;
      }
    }

    // Release held notes once the sound has died away.
    if (this.held.size) {
      if (rms < Math.max(this.gate(), this.heldPeak * 0.08)) this.quietHops++;
      else this.quietHops = 0;
      if (this.quietHops > 0.08 * sr / HOP) this.releaseAll(events, this.total);
    }
  }

  private accumulateNoise(mag2048: Float32Array) {
    const add = (acc: Float32Array | null, m: Float32Array) => {
      const a = acc ?? new Float32Array(m.length);
      for (let i = 0; i < m.length; i++) a[i] += m[i];
      return a;
    };
    this.noise2048 = add(this.noise2048, mag2048);
    if (this.calibHops % 8 === 0) {
      this.noise4096 = add(this.noise4096, magnitudeSpectrum(this.window(4096, this.total), 8192));
      this.noise8192 = add(this.noise8192, magnitudeSpectrum(this.window(8192, this.total)));
      this.noiseCount++;
    }
  }

  private finishCalibration() {
    const n = this.calibHops;
    if (this.noise2048) for (let i = 0; i < this.noise2048.length; i++) this.noise2048[i] /= n;
    const k = Math.max(1, this.noiseCount);
    for (const a of [this.noise4096, this.noise8192]) if (a) for (let i = 0; i < a.length; i++) a[i] /= k;
    const r = [...this.calibRms].sort((a, b) => a - b);
    this.noiseRms = Math.max(0.0002, r[Math.floor(r.length * 0.9)] ?? 0.0008);
    const f = this.calibFlux.slice(2);
    const mean = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
    const sd = Math.sqrt(f.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, f.length));
    this.fluxFloor = mean + 6 * sd + 2;
    this.fluxHist = [];
  }

  /** "New" spectrum: window starting at the onset minus what was ringing before. */
  private newSpectrum(onset: number, n: number): Spectrum {
    const size = 8192;
    const sr = this.opts.sampleRate;
    const start = onset - 96;
    const post = magnitudeSpectrum(this.window(n, start + n), size);
    const pre = magnitudeSpectrum(this.window(n, start), size);
    const noise = n === 8192 ? this.noise8192 : this.noise4096;
    for (let i = 0; i < post.length; i++) {
      // Old notes decay: subtract most of their energy, plus 2x room noise.
      post[i] = Math.max(0, post[i] - 0.95 * pre[i] - (noise ? 2 * noise[i] : 0));
    }
    return { mag: post, sampleRate: sr, size };
  }

  private analysePoly(p: Pending, n: number, events: NoteEvent[]) {
    const spec = this.newSpectrum(p.onset, n);
    if (!p.expected) p.expected = this.opts.expected?.() ?? [];
    const expected = p.expected;
    const ignore = this.opts.ignore?.() ?? new Set<number>();
    const mono = this.opts.mode === 'mono';
    let notes = expected.length
      ? detectGuided(spec, expected, ignore, this.opts.sensitivity)
      : detectFree(spec, mono ? 1 : 5, this.opts.sensitivity).filter((q) => !ignore.has(q));
    // "One note at a time": keep only the strongest (or the expected) note.
    if (mono && notes.length > 1) {
      const sal = saliences(spec);
      notes = [notes.reduce((b, q) => (expected.includes(q) && !expected.includes(b)) || sal[q] > sal[b] ? q : b)];
    }
    this.lastDecision = { stage: p.stage, notes };
    const vel = this.velocity(p.peakRms);
    for (const q of notes) {
      if (p.emitted.has(q)) continue;
      // Stage 2 only adds notes; it must not contradict stage 1 with an
      // octave/partial of what we already reported.
      if (p.stage === 2 && [...p.emitted].some((e) => isPartialOf(e, q) && !expected.includes(q))) continue;
      p.emitted.add(q);
      this.held.add(q);
      events.push({ type: 'on', pitch: q, velocity: vel, sample: p.onset });
    }
    this.heldPeak = Math.max(this.heldPeak, p.peakRms);
  }

  private velocity(peakRms: number) {
    return Math.max(20, Math.min(120, Math.round(20 + 330 * Math.sqrt(peakRms))));
  }

  private releaseAll(events: NoteEvent[], sample: number) {
    for (const q of this.held) events.push({ type: 'off', pitch: q, velocity: 0, sample });
    this.held.clear();
    this.heldPeak = 0;
    this.quietHops = 0;
  }
}

/**
 * Expected notes present in the spectrum (+ clearly heard foreign notes).
 * Notes are explained from low to high: each one is judged on what is left
 * of its partials (raw amplitudes), then only the *smooth* part of its
 * partials is removed, so notes sharing partials keep their evidence.
 * Notes sitting on partials of the chord (octave doublings…) use the
 * dedicated hidden-note test.
 */
export function detectGuided(spec: Spectrum, expected: number[], ignore: Set<number>, sensitivity = 1): number[] {
  const sal = saliences(spec);
  let ref = 0;
  for (let q = MIN_P; q <= MAX_P; q++) ref = Math.max(ref, sal[q]);
  if (ref <= 1e-7) return [];
  const thr = 0.16 / Math.max(0.4, sensitivity);
  const residual = cloneSpectrum(spec);
  const hits: number[] = [];
  const order = [...new Set([...expected, ...ignore])].sort((a, b) => a - b);
  for (const q of order) {
    const isExpected = expected.includes(q);
    if (isExpected && hits.some((p) => p < q && isPartialOf(p, q, 6))) continue;
    const a = partialAmps(residual, q);
    const score = strength(a) / ref;
    const peak = Math.max(...a);
    // The fundamental (or, for weak-bass notes, the 2nd partial) must be there,
    // so a lower note is not "found" only through a higher note's partials.
    const fundOk = a[0] >= 0.06 * peak || (q < 48 && a[1] >= 0.1 * peak);
    // Odd partials (1,3,5) much weaker than even ones (2,4,6): it is really
    // the octave above sounding.
    const odd = a[0] + a[2] + a[4];
    const even = a[1] + a[3] + a[5];
    // (If the octave above is expected too, it legitimately inflates the even ones.)
    const notOctaveAbove = odd >= (expected.includes(q + 12) ? 0.1 : 0.35) * even;
    const ok = score >= thr && fundOk && notOctaveAbove && (partialCount(a, 0.05) >= 2 || q >= 80);
    if (ok || (!isExpected && score > 0.05)) subtractNote(residual, q, smoothAmps(a));
    if (ok && isExpected) hits.push(q);
  }
  for (const q of expected) {
    if (hits.includes(q)) continue;
    const chord = [...new Set([...hits, ...ignore])].filter((x) => x !== q);
    // Only a note *above* others can hide inside their partials (a lower
    // note's fundamental is never shared, so pass 1 already judged it).
    // Truly hidden = its fundamental lands on a partial of a lower note.
    // Otherwise its own fundamental is free and pass 1's verdict stands.
    const lower = chord.filter((p) => p < q);
    if (!lower.some((p) => isPartialOf(p, q, 8)) || sharedPartials(q, lower) < 2) continue;
    // Thresholds calibrated on the synthetic-piano benchmark: the model's
    // bias depends on how many chord notes cover q's partials.
    const covering = chord.filter((p) => sharedPartials(q, [p]) >= 1);
    const octave = covering.some((p) => p < q && (q - p) % 12 === 0);
    const base = covering.length >= 2 ? HIDDEN_DB_CHORD : octave ? HIDDEN_DB : HIDDEN_DB + HIDDEN_NON_OCTAVE;
    const thrDb = base - Math.log2(Math.max(0.4, sensitivity)) * 2;
    const hx = hiddenNoteExcessDb(spec, q, chord);
    if (hx >= thrDb) hits.push(q);
  }
  // Octave confusion is the most common mic error: forgive it when the
  // octave neighbour is clearly there and was not itself expected.
  for (const q of expected) {
    if (hits.includes(q)) continue;
    for (const o of [q - 12, q + 12]) {
      // …and is not just an echo of notes we already found.
      const explained = hits.some((h) => h === o || isPartialOf(o, h) || isPartialOf(h, o));
      if (!expected.includes(o) && !explained && sal[o] / ref > 0.5) { hits.push(q); break; }
    }
  }
  // Foreign notes: what's left after explaining the expected ones.
  if (hits.length < expected.length || hits.length === 0) {
    const extra = detectBlind(residual, 2, 0.5, ref).filter(
      (q) => !expected.includes(q) && !ignore.has(q) && !hits.some((h) => isPartialOf(h, q) || Math.abs(h - q) % 12 === 0),
    );
    hits.push(...extra);
  }
  return [...new Set(hits)].sort((a, b) => a - b);
}

const HIDDEN_DB = 0.5;
const HIDDEN_DB_CHORD = -1;
const HIDDEN_NON_OCTAVE = 3;

const near = (f: number, g: number) => Math.abs(1200 * Math.log2(f / g)) < 45;

/** How many of q's first 6 partials coincide with partials of the chord notes. */
export function sharedPartials(q: number, chord: number[]): number {
  let n = 0;
  for (let k = 1; k <= 6; k++) {
    const f = partialFreq(q, k);
    if (chord.some((c) => Array.from({ length: 12 }, (_, h) => partialFreq(c, h + 1)).some((g) => near(f, g)))) n++;
  }
  return n;
}

interface Envelope { alpha: number; beta: number; spreadDb: number }


/** Fit log(a) = alpha + beta*log(h) on the partials of `n` shared with no other note. */
function fitEnvelope(spec: Spectrum, n: number, others: number[]): Envelope | null {
  const a = partialAmps(spec, n);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let h = 1; h <= 12; h++) {
    const f = partialFreq(n, h);
    if (a[h - 1] <= 0) continue;
    if (others.some((o) => Array.from({ length: 12 }, (_, k) => partialFreq(o, k + 1)).some((g) => near(f, g)))) continue;
    xs.push(Math.log(h));
    ys.push(Math.log(a[h - 1]));
  }
  if (xs.length < 2) return null;
  const mx = xs.reduce((x, y) => x + y, 0) / xs.length;
  const my = ys.reduce((x, y) => x + y, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  const beta = sxx > 0 ? Math.min(0, sxy / sxx) : -1;
  const alpha = my - beta * mx;
  let res = 0;
  xs.forEach((x, i) => { res += (ys[i] - (alpha + beta * x)) ** 2; });
  return { alpha, beta, spreadDb: xs.length > 2 ? 8.686 * Math.sqrt(res / (xs.length - 2)) : 4 };
}

/**
 * Evidence (dB, normalised by envelope irregularity) that note `q` sounds,
 * when its partials coincide with partials of the other notes `chord`.
 * Each other note's envelope is fitted on its free partials; their predicted
 * contributions are summed at each of q's partials, and the measured excess
 * over that prediction is averaged.
 */
export function hiddenNoteExcessDb(spec: Spectrum, q: number, chord: number[]): number {
  const env = new Map<number, Envelope>();
  for (const n of chord) {
    const e = fitEnvelope(spec, n, [...chord.filter((x) => x !== n), q]);
    if (e) env.set(n, e);
  }
  const ex: number[] = [];
  let spread = 0;
  for (let k = 1; k <= 6; k++) {
    const f = partialFreq(q, k);
    let pred = 0;
    let shared = false;
    for (const n of chord) {
      for (let h = 1; h <= 12; h++) {
        if (!near(f, partialFreq(n, h))) continue;
        shared = true;
        const e = env.get(n);
        // Partials of different notes have unrelated phases: powers add up.
        if (e) { pred += Math.exp(2 * (e.alpha + e.beta * Math.log(h))); spread = Math.max(spread, e.spreadDb); }
      }
    }
    if (!shared || pred <= 0) continue;
    const a = peakNear(spec, f);
    if (a <= 0) continue;
    ex.push(10 * Math.log10((a * a) / pred));
  }
  if (ex.length < 1) return -Infinity;
  let num = 0;
  let den = 0;
  ex.forEach((e, i) => { const w = 1 / (1 + i * 0.3); num += Math.max(-12, Math.min(18, e)) * w; den += w; });
  return (num / den) * (4 / Math.max(3, spread || 4));
}

/**
 * Free play (no expectations): blind estimation, then octave/twelfth
 * doublings hidden in the found notes' partials, with a stricter threshold.
 */
const FREE_REL = 0.4;

export function detectFree(spec: Spectrum, maxNotes: number, sensitivity = 1): number[] {
  const found = detectBlind(spec, maxNotes, FREE_REL / sensitivity);
  if (maxNotes <= 1) return found;
  for (const p of [...found]) {
    for (const q of [p + 12, p + 19, p + 24]) {
      if (found.includes(q) || found.length >= maxNotes || q > MAX_P) continue;
      const chord = found.filter((x) => x !== q);
      const thr = (q - p === 12 ? HIDDEN_DB : HIDDEN_DB + HIDDEN_NON_OCTAVE) + 2 - Math.log2(Math.max(0.4, sensitivity)) * 2;
      if (hiddenNoteExcessDb(spec, q, chord) >= thr) found.push(q);
    }
  }
  return found.sort((a, b) => a - b);
}

/** Blind iterative estimation with spectral-smoothness subtraction. */
export function detectBlind(specIn: Spectrum, maxNotes = 5, relThreshold = 0.3, absRef?: number): number[] {
  const spec = cloneSpectrum(specIn);
  const found: number[] = [];
  let first = absRef ?? 0;
  let globalMax = 0;
  for (const v of specIn.mag) if (v > globalMax) globalMax = v;
  for (let iter = 0; iter < maxNotes; iter++) {
    let best = -1;
    let bestS = 0;
    let bestSm: number[] = [];
    for (let q = MIN_P; q <= MAX_P; q++) {
      if (found.includes(q)) continue;
      const a = partialAmps(spec, q);
      // A real note needs energy at its fundamental or 2nd partial.
      if (Math.max(a[0], a[1]) < 0.08 * globalMax) continue;
      const sm = smoothAmps(a);
      if (partialCount(sm, 0.05) < 2 && q < 80) continue;
      const s = strength(sm);
      if (s > bestS) { bestS = s; best = q; bestSm = sm; }
    }
    if (best < 0) break;
    if (first === 0) first = bestS;
    else if (bestS < first * relThreshold) break;
    found.push(best);
    subtractNote(spec, best, bestSm);
  }
  return found.sort((a, b) => a - b);
}

