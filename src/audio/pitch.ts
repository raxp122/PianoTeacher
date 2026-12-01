import { frequencyToPitch, pitchToFrequency } from '../core/notes';

/** Lowest / highest pitch the microphone analysis considers. */
export const MIC_MIN = 33; // A1
export const MIC_MAX = 100; // E7

/**
 * YIN monophonic pitch detector. Returns frequency (Hz) and a clarity
 * score (1 = perfectly periodic), or null when no clear pitch.
 */
export function yin(buf: Float32Array, sampleRate: number, threshold = 0.15): { freq: number; clarity: number } | null {
  const half = Math.floor(buf.length / 2);
  const minTau = Math.floor(sampleRate / pitchToFrequency(MIC_MAX + 2));
  const maxTau = Math.min(half - 1, Math.ceil(sampleRate / pitchToFrequency(MIC_MIN - 2)));
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const diff = buf[i] - buf[i + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  // Cumulative mean normalized difference.
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += d[tau];
    d[tau] = running === 0 ? 1 : (d[tau] * tau) / running;
  }
  let tau = -1;
  for (let t = Math.max(2, minTau); t < maxTau; t++) {
    if (d[t] < threshold) {
      while (t + 1 < maxTau && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic interpolation.
  const a = d[tau - 1];
  const b = d[tau];
  const c = d[tau + 1] ?? b;
  const denom = a + c - 2 * b;
  const shift = denom !== 0 ? (a - c) / (2 * denom) : 0;
  return { freq: sampleRate / (tau + shift), clarity: 1 - b };
}

/** Peak magnitude around frequency `f` (± a quarter tone). */
export function peakAt(mag: Float32Array, f: number, sampleRate: number): number {
  const n = mag.length * 2;
  const bin = (f * n) / sampleRate;
  if (bin >= mag.length - 1) return 0;
  const delta = Math.max(1, bin * 0.015);
  const lo = Math.max(0, Math.floor(bin - delta));
  const hi = Math.min(mag.length - 1, Math.ceil(bin + delta));
  let m = 0;
  for (let i = lo; i <= hi; i++) if (mag[i] > m) m = mag[i];
  return m;
}

const HARMONICS = 8;
const WEIGHTS = Array.from({ length: HARMONICS }, (_, i) => 1 / Math.pow(i + 1, 0.5));

/** Harmonic-sum salience of a pitch in a magnitude spectrum. */
export function salience(mag: Float32Array, sampleRate: number, pitch: number): number {
  const f0 = pitchToFrequency(pitch);
  let s = 0;
  for (let h = 0; h < HARMONICS; h++) s += WEIGHTS[h] * peakAt(mag, f0 * (h + 1), sampleRate);
  return s;
}

/**
 * True when odd harmonics are much weaker than even ones: the energy most
 * likely belongs to the octave above (classic "octave down" error).
 */
function looksLikeOctaveAbove(mag: Float32Array, sampleRate: number, pitch: number): boolean {
  const f0 = pitchToFrequency(pitch);
  const odd = peakAt(mag, f0, sampleRate) + peakAt(mag, 3 * f0, sampleRate) + peakAt(mag, 5 * f0, sampleRate);
  const even = peakAt(mag, 2 * f0, sampleRate) + peakAt(mag, 4 * f0, sampleRate) + peakAt(mag, 6 * f0, sampleRate);
  return odd < 0.3 * even;
}

function suppress(mag: Float32Array, sampleRate: number, pitch: number) {
  const f0 = pitchToFrequency(pitch);
  const n = mag.length * 2;
  for (let h = 1; h <= HARMONICS; h++) {
    const bin = (f0 * h * n) / sampleRate;
    const delta = Math.max(2, bin * 0.03);
    for (let i = Math.max(0, Math.floor(bin - delta)); i <= Math.min(mag.length - 1, Math.ceil(bin + delta)); i++) {
      // Shared partials are reduced, not erased, so other notes keep some energy.
      mag[i] *= h === 1 ? 0.05 : 0.35;
    }
  }
}

/**
 * Blind polyphonic estimate: iteratively pick the most salient pitch and
 * remove its harmonics. Experimental by nature.
 */
export function detectPolyphonic(magIn: Float32Array, sampleRate: number, maxNotes = 4, relThreshold = 0.3): number[] {
  const mag = magIn.slice();
  const found: number[] = [];
  let globalMax = 0;
  for (let i = 0; i < mag.length; i++) if (mag[i] > globalMax) globalMax = mag[i];
  let first = 0;
  for (let iter = 0; iter < maxNotes; iter++) {
    let best = -1;
    let bestS = 0;
    for (let p = MIC_MIN; p <= MIC_MAX; p++) {
      if (found.includes(p)) continue;
      // A real note needs energy at its fundamental or 2nd harmonic.
      const f0 = pitchToFrequency(p);
      const fund = peakAt(mag, f0, sampleRate);
      if (fund < 0.05 * globalMax || Math.max(fund, peakAt(mag, 2 * f0, sampleRate)) < 0.12 * globalMax) continue;
      const s = salience(mag, sampleRate, p);
      if (s > bestS) { bestS = s; best = p; }
    }
    if (best < 0) break;
    if (iter === 0) first = bestS;
    else if (bestS < first * relThreshold) break;
    let pitch = best;
    const fBest = pitchToFrequency(best);
    // Weak fundamental compared to the octave above: it's the octave above.
    if (looksLikeOctaveAbove(mag, sampleRate, pitch) || peakAt(mag, fBest, sampleRate) < 0.25 * peakAt(mag, 2 * fBest, sampleRate)) pitch += 12;
    if (!found.includes(pitch)) found.push(pitch);
    suppress(mag, sampleRate, best);
    if (pitch !== best) suppress(mag, sampleRate, pitch);
  }
  return found.sort((a, b) => a - b);
}

/**
 * Guided detection: we know which notes are expected, so check each one's
 * evidence in the spectrum. Much more reliable than blind detection.
 * Returns the expected pitches that are present, plus (when nothing
 * expected is heard) the dominant pitch, so wrong notes still register.
 */
export function detectGuided(
  mag: Float32Array,
  sampleRate: number,
  expected: number[],
  opts: { sensitivity: number; ignore?: Set<number> } = { sensitivity: 1 },
): number[] {
  const free = detectPolyphonic(mag, sampleRate, 3, 0.35).filter((p) => !opts.ignore?.has(p));
  let maxS = 0;
  for (let p = MIC_MIN; p <= MIC_MAX; p++) maxS = Math.max(maxS, salience(mag, sampleRate, p));
  if (maxS === 0) return [];
  const thr = 0.28 / Math.max(0.3, opts.sensitivity);
  const hits = new Set<number>();
  for (const p of expected) {
    const s = salience(mag, sampleRate, p) / maxS;
    const fundamental = peakAt(mag, pitchToFrequency(p), sampleRate) + peakAt(mag, pitchToFrequency(p) * 2, sampleRate);
    if (s >= thr && fundamental > 0) hits.add(p);
    // Octave confusion is the most common mic error: forgive it.
    else if (free.includes(p + 12) || free.includes(p - 12)) hits.add(p);
  }
  if (hits.size === 0 && free.length) return [free[0]];
  // Chord incomplete: also report clearly-heard foreign notes, so a wrong
  // chord counts as an error (unless they are octaves of what we found).
  if (hits.size < expected.length) {
    const exp = new Set(expected);
    for (const p of free) {
      if (exp.has(p) || [...hits].some((h) => Math.abs(p - h) % 12 === 0)) continue;
      hits.add(p);
    }
  }
  return [...hits].sort((a, b) => a - b);
}

export function freqToNearestPitch(freq: number): number {
  return Math.round(frequencyToPitch(freq));
}
