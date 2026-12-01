/**
 * Synthetic piano used to benchmark the microphone analysis offline.
 * Not meant to sound nice: meant to be *hard* in the ways a real piano
 * recorded by a laptop mic is hard — irregular partial amplitudes, string
 * inharmonicity, weak bass fundamentals, hammer noise, partials decaying at
 * different rates, ringing notes (pedal/legato), hand asynchrony, room noise.
 */
import { pitchToFrequency } from '../../core/notes';

export interface FakeNote {
  pitch: number;
  start: number; // seconds
  dur: number; // seconds the key is held
  vel?: number; // 1..127
}

export interface RenderOpts {
  sampleRate?: number;
  pedal?: boolean; // notes keep ringing after release
  noise?: number; // room noise amplitude
  seed?: number;
  /** Random partial amplitude jitter in dB (std). */
  jitterDb?: number;
  tail?: number; // extra seconds after the last note
}

export function rng(seed: number) {
  // Scramble the seed and warm up: small seeds give near-zero first outputs.
  let s = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  for (let i = 0; i < 8; i++) { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; }
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}

export function inharmonicity(pitch: number) {
  // Rough values for a small upright/digital-piano sample set.
  return 0.00012 * Math.pow(2, (pitch - 21) / 22);
}

export function renderPiano(notes: FakeNote[], o: RenderOpts = {}): Float32Array {
  const sr = o.sampleRate ?? 48000;
  const r = rng(o.seed ?? 1);
  const end = Math.max(...notes.map((n) => n.start + n.dur)) + (o.tail ?? 1);
  const out = new Float32Array(Math.ceil(end * sr));
  const jitter = o.jitterDb ?? 4;
  for (const n of notes) {
    const f0 = pitchToFrequency(n.pitch);
    const B = inharmonicity(n.pitch);
    const vel = (n.vel ?? 80) / 127;
    const amp = 0.08 * Math.pow(vel, 1.5);
    const s0 = Math.floor(n.start * sr);
    const relAt = n.dur;
    const ringFor = o.pedal ? 3.5 : 0.25;
    const len = Math.min(out.length - s0, Math.ceil((n.dur + ringFor) * sr));
    const brightness = 0.6 + vel * 0.8;
    for (let h = 1; h <= 18; h++) {
      const f = f0 * h * Math.sqrt(1 + B * h * h);
      if (f > sr / 2 - 500) break;
      let a = Math.pow(h, -(1.6 - brightness * 0.5));
      if (n.pitch < 48 && h === 1) a *= 0.25 + (n.pitch - 21) / 27 * 0.5; // weak bass fundamentals
      if (n.pitch < 40 && h === 2) a *= 0.6;
      a *= Math.pow(10, (gauss(r) * jitter) / 20);
      // Hammer position (~1/8 of the string) kills partials near multiples of 8.
      if (h % 8 === 0) a *= 0.2;
      const decay = 0.6 + 0.18 * h + (n.pitch - 60) * 0.02;
      const phase = r() * Math.PI * 2;
      const det = 1 + (r() - 0.5) * 0.0006; // slight detune between strings
      const w = (2 * Math.PI * f * det) / sr;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let env = Math.min(1, t / 0.003) * Math.exp(-t * Math.max(0.3, decay));
        if (t > relAt) env *= Math.exp(-(t - relAt) / (o.pedal ? 1.2 : 0.06));
        out[s0 + i] += amp * a * env * Math.sin(w * i + phase);
      }
    }
    // Hammer noise: short broadband click.
    const clickLen = Math.floor(0.012 * sr);
    for (let i = 0; i < clickLen && s0 + i < out.length; i++) {
      out[s0 + i] += amp * 0.25 * (r() * 2 - 1) * Math.exp(-i / (0.003 * sr));
    }
  }
  const noise = o.noise ?? 0.0006;
  // Pinkish room noise (one-pole lowpassed white noise + a mains hum).
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    lp = lp * 0.95 + (r() * 2 - 1) * 0.05;
    out[i] += noise * (lp * 4 + (r() * 2 - 1) * 0.3) + noise * 0.5 * Math.sin((2 * Math.PI * 50 * i) / sr);
  }
  return out;
}
