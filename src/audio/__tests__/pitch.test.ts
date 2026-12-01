import { describe, expect, it } from 'vitest';
import { pitchToFrequency } from '../../core/notes';
import { magnitudeSpectrum } from '../fft';
import { detectGuided, detectPolyphonic, freqToNearestPitch, yin } from '../pitch';

const SR = 48000;

/** Piano-ish tone: decaying harmonics with slight inharmonicity. */
function tone(pitches: number[], n = 8192, noise = 0.01): Float32Array {
  const buf = new Float32Array(n);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const p of pitches) {
    const f0 = pitchToFrequency(p);
    for (let h = 1; h <= 10; h++) {
      const f = f0 * h * Math.sqrt(1 + 0.0004 * h * h);
      if (f > SR / 2) break;
      const amp = (p < 48 && h === 1 ? 0.4 : 1) / Math.pow(h, 1.1);
      const ph = h * 0.7 + p;
      for (let i = 0; i < n; i++) buf[i] += amp * Math.sin((2 * Math.PI * f * i) / SR + ph);
    }
  }
  for (let i = 0; i < n; i++) buf[i] = buf[i] * 0.1 + noise * rnd();
  return buf;
}

describe('yin', () => {
  for (const p of [45, 57, 60, 69, 76, 84]) {
    it(`finds pitch ${p}`, () => {
      const r = yin(tone([p], 4096), SR)!;
      expect(r).not.toBeNull();
      expect(freqToNearestPitch(r.freq)).toBe(p);
    });
  }
});

describe('polyphonic', () => {
  it('finds a single note', () => {
    expect(detectPolyphonic(magnitudeSpectrum(tone([60])), SR, 4)).toEqual([60]);
  });
  it('finds a C major triad', () => {
    const res = detectPolyphonic(magnitudeSpectrum(tone([60, 64, 67])), SR, 4);
    expect(res).toEqual(expect.arrayContaining([60, 64, 67]));
    expect(res.length).toBeLessThanOrEqual(4);
  });
  for (const chord of [[57, 60, 64], [55, 59, 62, 65], [48, 52, 55], [48, 55, 64], [62, 65, 69, 72]]) {
    it(`finds chord ${chord.join(',')}`, () => {
      const res = detectPolyphonic(magnitudeSpectrum(tone(chord)), SR, 4);
      expect(res).toEqual(chord);
    });
  }
  it('guided: confirms the expected chord', () => {
    const mag = magnitudeSpectrum(tone([48, 64, 67]));
    expect(detectGuided(mag, SR, [48, 64, 67])).toEqual([48, 64, 67]);
  });
  it('guided: reports only the expected notes actually played', () => {
    const mag = magnitudeSpectrum(tone([60, 67]));
    expect(detectGuided(mag, SR, [60, 64, 67])).toEqual([60, 67]);
  });
  it('guided: a partly wrong chord reports the foreign note', () => {
    const mag = magnitudeSpectrum(tone([60, 64, 69]));
    expect(detectGuided(mag, SR, [60, 64, 67])).toEqual([60, 64, 69]);
  });
  it('guided: a wrong note is reported as itself', () => {
    const mag = magnitudeSpectrum(tone([62]));
    expect(detectGuided(mag, SR, [60])).toEqual([62]);
  });
});
