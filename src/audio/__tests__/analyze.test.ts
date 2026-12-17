import { describe, expect, it } from 'vitest';
import { analyzeSignal, type AudioAnalysis } from '../analyze';

const SR = 11025;
const f = (p: number) => 440 * 2 ** ((p - 69) / 12);

/** A little pop track: drums on every beat, bass on the root, a sustained triad. */
function synth(bpm: number, prog: [number, number[]][], beatsPerChord: number, repeats: number, offset = 0, subs: number[] = []): Float32Array {
  const beat = 60 / bpm;
  const total = offset + prog.length * beatsPerChord * repeats * beat + 0.5;
  const x = new Float32Array(Math.ceil(total * SR));
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  let t0 = offset;
  for (let r = 0; r < repeats; r++) {
    for (const [bass, triad] of prog) {
      const len = beatsPerChord * beat;
      const s0 = Math.floor(t0 * SR);
      const s1 = Math.floor((t0 + len) * SR);
      for (let i = s0; i < s1 && i < x.length; i++) {
        const t = (i - s0) / SR;
        let v = 0.35 * Math.sin(2 * Math.PI * f(bass) * t) + 0.15 * Math.sin(2 * Math.PI * 2 * f(bass) * t);
        for (const p of triad) v += 0.12 * (Math.sin(2 * Math.PI * f(p) * t) + 0.4 * Math.sin(2 * Math.PI * 2 * f(p) * t) + 0.2 * Math.sin(2 * Math.PI * 3 * f(p) * t));
        x[i] += v * Math.min(1, t * 50);
      }
      for (let b = 0; b < beatsPerChord; b++) {
        const sb = Math.floor((t0 + b * beat) * SR);
        const accent = b % 2 === 0 ? 1 : 0.6;
        for (const sub of subs) {
          const ss = Math.floor((t0 + (b + sub) * beat) * SR);
          for (let i = 0; i < 0.04 * SR && ss + i < x.length; i++) x[ss + i] += 0.5 * Math.exp(-i / (0.006 * SR)) * rnd();
        }
        for (let i = 0; i < 0.08 * SR && sb + i < x.length; i++) {
          const e = Math.exp(-i / (0.015 * SR));
          x[sb + i] += accent * e * (0.8 * rnd() + Math.sin(2 * Math.PI * 60 * i / SR));
        }
      }
      t0 += len;
    }
  }
  return x;
}

const name = (a: AudioAnalysis, t: number) => {
  const c = a.chords.find((s) => s.time <= t && t < s.end);
  return c ? `${c.root}${c.quality}` : '?';
};

describe('audio analysis', () => {
  const prog: [number, number[]][] = [[36, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]]];

  it('finds tempo, key and a I-V-vi-IV progression', () => {
    const x = synth(100, prog, 4, 4, 0.3);
    const a = analyzeSignal(x, SR);
    expect(Math.abs(a.bpm - 100)).toBeLessThanOrEqual(3);
    expect(a.beatsPerBar).toBe(4);
    expect(a.key).toEqual({ root: 0, minor: false });
    const beat = 0.6;
    let ok = 0;
    let n = 0;
    const want = ['0maj', '7maj', '9min', '5maj'];
    for (let bar = 0; bar < 16; bar++) {
      const mid = 0.3 + bar * 4 * beat + 2 * beat;
      n++;
      if (name(a, mid) === want[bar % 4]) ok++;
    }
    expect(ok / n).toBeGreaterThanOrEqual(0.9);
    // Chord changes land on the bar lines (within a beat).
    const changes = a.chords.slice(1, 8).map((c) => c.time);
    for (const t of changes) {
      const rel = ((t - 0.3) / (4 * beat)) % 1;
      expect(Math.min(rel, 1 - rel)).toBeLessThan(0.3);
    }
  });

  it('handles a minor song at another tempo', () => {
    const minor: [number, number[]][] = [[45, [57, 60, 64]], [41, [57, 60, 65]], [36, [55, 60, 64]], [43, [55, 59, 62]]];
    const a = analyzeSignal(synth(128, minor, 4, 4), SR);
    expect(Math.abs(a.bpm - 128)).toBeLessThanOrEqual(4);
    expect(a.key.root === 9 && a.key.minor || a.key.root === 0 && !a.key.minor).toBe(true);
    const beat = 60 / 128;
    expect(name(a, 2 * beat)).toBe('9min');
    expect(name(a, 6 * beat)).toBe('5maj');
  });

  it('marks silence as no chord', () => {
    const x = new Float32Array(SR * 6);
    const a = analyzeSignal(x, SR);
    expect(a.chords.every((c) => c.quality === 'N')).toBe(true);
  });

  it('tells a triplet feel from straight eighths', () => {
    expect(analyzeSignal(synth(120, prog, 4, 3, 0, [1 / 3, 2 / 3]), SR).feel).toBe('triplet');
    // A slow 12/8 ballad: not heard 1.5× too fast.
    const slow = analyzeSignal(synth(75, prog, 4, 3, 0, [1 / 3, 2 / 3]), SR);
    expect(slow.feel).toBe('triplet');
    expect(Math.abs(slow.bpm - 75)).toBeLessThanOrEqual(3);
    expect(analyzeSignal(synth(120, prog, 4, 3, 0, [0.5]), SR).feel).toBe('straight');
  });

  it('hears an inversion in the bass and measures loudness', () => {
    const inv: [number, number[]][] = [[40, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]]];
    const a = analyzeSignal(synth(100, inv, 4, 3), SR);
    const c = a.chords.find((x) => x.root === 0 && x.quality === 'maj');
    expect(c?.bass).toBe(4);
    expect(a.chords.find((x) => x.root === 7)?.bass).toBeUndefined();
    expect(a.loud!.length).toBe(a.beats.length);
    expect(Math.max(...a.loud!)).toBeGreaterThan(0.8);
    expect(a.version).toBe(2);
  });
});
