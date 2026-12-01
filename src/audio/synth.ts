import { pitchToFrequency } from '../core/notes';

interface Voice {
  gain: GainNode;
  oscs: OscillatorNode[];
  released: boolean;
}

/**
 * Small piano-like synth built on Web Audio (no samples to download).
 * Good enough for listening to a piece or hearing what you play when the
 * piano's own sound is not used. Honours the sustain pedal.
 */
class Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Map<string, Voice>();
  private sustain = false;
  private sustained = new Set<string>();
  volume = 0.6;

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Must be called from a user gesture at least once (browser autoplay rules). */
  unlock() {
    this.ensure();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  noteOn(pitch: number, velocity = 90, key = `live:${pitch}`, when = 0) {
    const ctx = this.ensure();
    this.stop(key, 0.02);
    const t = when > 0 ? when : ctx.currentTime;
    const f = pitchToFrequency(pitch);
    const v = Math.pow(velocity / 127, 1.6) * 0.5;
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(16000, f * (3 + (velocity / 127) * 10));
    filter.Q.value = 0.3;
    // Lower notes ring longer, like a real string.
    const decay = 1.2 + 5 * (1 - (pitch - 21) / 87);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.005);
    gain.gain.setTargetAtTime(v * 0.35, t + 0.005, 0.25);
    gain.gain.setTargetAtTime(0, t + 0.4, decay);
    const partials: [OscillatorType, number, number][] = [
      ['triangle', 1, 1],
      ['sine', 2, 0.35],
      ['sine', 3, 0.12],
      ['sine', 1.003, 0.4],
    ];
    const oscs = partials.map(([type, mult, amp]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(filter);
      o.start(t);
      return o;
    });
    filter.connect(gain).connect(this.master!);
    this.voices.set(key, { gain, oscs, released: false });
  }

  noteOff(pitch: number, key = `live:${pitch}`, when = 0) {
    if (this.sustain && when === 0) {
      this.sustained.add(key);
      return;
    }
    this.stop(key, 0.12, when);
  }

  private stop(key: string, release: number, when = 0) {
    const v = this.voices.get(key);
    if (!v || !this.ctx) return;
    const t = when > 0 ? when : this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, release / 3);
    for (const o of v.oscs) o.stop(t + release * 3);
    this.voices.delete(key);
    this.sustained.delete(key);
  }

  /** Schedule a whole note (used by playback / accompaniment). */
  play(pitch: number, velocity: number, durationSec: number, key: string) {
    const ctx = this.ensure();
    this.noteOn(pitch, velocity, key, ctx.currentTime);
    this.stop(key, 0.15, ctx.currentTime + Math.max(0.05, durationSec));
    // stop() removed the voice from the map immediately; that's fine, the
    // scheduled envelope still runs. Keep map clean.
  }

  setSustain(down: boolean) {
    this.sustain = down;
    if (!down) {
      for (const key of [...this.sustained]) this.stop(key, 0.15);
      this.sustained.clear();
    }
  }

  allOff() {
    for (const key of [...this.voices.keys()]) this.stop(key, 0.05);
    this.sustained.clear();
  }

  get currentTime() {
    return this.ctx?.currentTime ?? 0;
  }
}

export const synth = new Synth();
