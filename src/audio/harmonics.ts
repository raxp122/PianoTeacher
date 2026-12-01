/**
 * Harmonic analysis for piano notes, based on the "spectral smoothness"
 * principle (Klapuri 2003): a note's partial amplitudes form a smooth
 * envelope, so when a lower note is "explained away" we only remove the
 * smooth part of its partials. Energy left on shared partials (e.g. the
 * octave above, whose partials all coincide with the lower note's even
 * partials) then reveals the other notes.
 */
import { pitchToFrequency } from '../core/notes';

export const H = 12; // partials considered
export const MIN_P = 28; // E1
export const MAX_P = 103; // G7

export function inharmonicityOf(pitch: number) {
  return 0.00012 * Math.pow(2, (pitch - 21) / 22);
}

/** Frequency of partial h (1-based), with piano string stretching. */
export function partialFreq(pitch: number, h: number) {
  return pitchToFrequency(pitch) * h * Math.sqrt(1 + inharmonicityOf(pitch) * h * h);
}

export interface Spectrum {
  mag: Float32Array; // size/2 bins
  sampleRate: number;
  size: number; // FFT size
}

/** Bin range covering ±tolerance around frequency f. */
function binRange(s: Spectrum, f: number, tol: number): [number, number] {
  const bin = (f * s.size) / s.sampleRate;
  const d = Math.max(1.2, bin * tol);
  return [Math.max(1, Math.floor(bin - d)), Math.min(s.mag.length - 2, Math.ceil(bin + d))];
}

/** Peak magnitude near f (± ~quarter tone, wider for high partials). */
export function peakNear(s: Spectrum, f: number, tol = 0.017): number {
  if (f >= s.sampleRate / 2 - 200) return 0;
  const [lo, hi] = binRange(s, f, tol);
  // Only a real local maximum counts: the slope of a neighbouring note's
  // peak leaking into the window is heavily discounted.
  let m = 0;
  let edge = 0;
  for (let i = lo; i <= hi; i++) {
    const v = s.mag[i];
    if (v >= s.mag[i - 1] && v >= s.mag[i + 1]) { if (v > m) m = v; }
    else if (v > edge) edge = v;
  }
  return Math.max(m, edge * 0.15);
}

export function partialAmps(s: Spectrum, pitch: number, tolFor = (h: number) => 0.012 + 0.0015 * h): number[] {
  const a: number[] = [];
  for (let h = 1; h <= H; h++) a.push(peakNear(s, partialFreq(pitch, h), tolFor(h)));
  return a;
}

/** Smooth envelope: each partial capped by the mean of its neighbours. */
export function smoothAmps(a: number[]): number[] {
  const s = a.slice();
  for (let h = 1; h < a.length - 1; h++) s[h] = Math.min(a[h], (a[h - 1] + a[h + 1]) / 2 + 0.25 * a[h] * 0);
  s[a.length - 1] = Math.min(a[a.length - 1], a[a.length - 2]);
  return s;
}

const W = Array.from({ length: H }, (_, h) => 1 / Math.pow(h + 1, 0.35));

/** Weighted sum of (smoothed) partial amplitudes. */
export function strength(amps: number[]): number {
  let e = 0;
  for (let h = 0; h < amps.length; h++) e += W[h] * amps[h];
  return e;
}

/** Remove (in place) the given partial amplitudes of a note from the spectrum. */
export function subtractNote(s: Spectrum, pitch: number, amps: number[], factor = 1) {
  for (let h = 1; h <= H; h++) {
    const f = partialFreq(pitch, h);
    if (f >= s.sampleRate / 2 - 200) break;
    const [lo, hi] = binRange(s, f, 0.012 + 0.0015 * h);
    const a = amps[h - 1] * factor;
    // Remove the peak and its window leakage proportionally.
    let peak = 0;
    for (let i = lo; i <= hi; i++) peak = Math.max(peak, s.mag[i]);
    if (peak <= 0) continue;
    const ratio = Math.min(1, a / peak);
    for (let i = lo - 1; i <= hi + 1; i++) if (i >= 0 && i < s.mag.length) s.mag[i] *= 1 - ratio;
  }
}

export function cloneSpectrum(s: Spectrum): Spectrum {
  return { ...s, mag: s.mag.slice() };
}

/** Number of partials clearly present (relative to the strongest one). */
export function partialCount(amps: number[], rel = 0.12): number {
  const m = Math.max(...amps);
  if (m <= 0) return 0;
  return amps.filter((a) => a >= m * rel).length;
}

/** Salience of every candidate pitch (smoothed harmonic sum). */
export function saliences(s: Spectrum, lo = MIN_P, hi = MAX_P): Float32Array {
  const out = new Float32Array(hi + 1);
  for (let p = lo; p <= hi; p++) out[p] = strength(smoothAmps(partialAmps(s, p)));
  return out;
}

/** Is f an (approximate) partial of pitch p (h >= 2)? */
export function isPartialOf(p: number, q: number, maxH = 8): boolean {
  const fq = pitchToFrequency(q);
  for (let h = 2; h <= maxH; h++) {
    if (Math.abs(1200 * Math.log2(fq / partialFreq(p, h))) < 40) return true;
  }
  return false;
}
