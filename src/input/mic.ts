import { magnitudeSpectrum } from '../audio/fft';
import { detectGuided, detectPolyphonic, freqToNearestPitch, MIC_MAX, MIC_MIN, yin } from '../audio/pitch';
import { inputBus } from './bus';

export type MicMode = 'mono' | 'poly';

export interface MicState {
  status: 'off' | 'starting' | 'calibrating' | 'on' | 'denied' | 'unsupported' | 'error';
  level: number; // 0..1 for the meter
  gate: number; // 0..1
  lastNotes: number[];
}

export interface MicConfig {
  mode: MicMode;
  /** 0.5 (strict) … 2 (sensitive). */
  sensitivity: number;
  /** Detection delay compensation for timing (ms). */
  latencyMs: number;
}

interface Context {
  /** Notes the practice engine expects now (enables guided detection). */
  expected?: () => number[];
  /** Notes the app itself is playing (to not hear them as yours). */
  ignore?: () => Set<number>;
}

type Listener = (s: MicState) => void;

const FFT_SIZE = 8192;
const YIN_SIZE = 2048;
const RMS_SIZE = 1024;
const ANALYZE_DELAY_MS = 60; // let the attack settle before analysing
const MIN_ONSET_GAP_MS = 90;

/**
 * Microphone input: detects note attacks (onsets) and figures out which
 * pitches were played, then publishes them on the input bus like MIDI.
 */
class MicManager {
  state: MicState = { status: 'off', level: 0, gate: 0, lastNotes: [] };
  config: MicConfig = { mode: 'poly', sensitivity: 1, latencyMs: 80 };
  private listeners = new Set<Listener>();
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private timer = 0;
  private buf = new Float32Array(FFT_SIZE);
  private context: Context = {};
  private noiseFloor = 0.002;
  private env = 0;
  private lastOnset = 0;
  private pendingAnalysis = 0;
  private preOnsetSpectrum: Float32Array | null = null;
  private lastSpectrum: Float32Array | null = null;
  private held: number[] = [];
  private peakRms = 0;
  private monoCandidate = { pitch: -1, frames: 0 };
  private lastEmit = 0;

  get supported() {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.state);
    return () => { this.listeners.delete(fn); };
  }

  private set(p: Partial<MicState>) {
    this.state = { ...this.state, ...p };
    for (const l of this.listeners) l(this.state);
  }

  setConfig(c: Partial<MicConfig>) {
    this.config = { ...this.config, ...c };
  }

  setContext(c: Context) {
    this.context = c;
  }

  clearContext() {
    this.context = {};
  }

  async start() {
    if (!this.supported) { this.set({ status: 'unsupported' }); return; }
    if (this.stream) return;
    this.set({ status: 'starting' });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      this.set({ status: (e as Error).name === 'NotAllowedError' ? 'denied' : 'error' });
      return;
    }
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = FFT_SIZE;
    this.analyser.smoothingTimeConstant = 0;
    src.connect(this.analyser);
    await this.calibrate();
    this.timer = window.setInterval(() => this.tick(), 12);
  }

  stop() {
    clearInterval(this.timer);
    this.releaseHeld();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.set({ status: 'off', level: 0 });
  }

  get active() {
    return this.stream !== null;
  }

  /** Measure background noise for ~1.2 s to set the gate. Stay quiet! */
  async calibrate() {
    if (!this.analyser) return;
    this.set({ status: 'calibrating' });
    const samples: number[] = [];
    await new Promise<void>((resolve) => {
      const id = window.setInterval(() => {
        samples.push(this.rms());
        if (samples.length >= 60) { clearInterval(id); resolve(); }
      }, 20);
    });
    samples.sort((a, b) => a - b);
    this.noiseFloor = Math.max(0.0015, samples[Math.floor(samples.length * 0.9)]);
    this.set({ status: 'on' });
  }

  private rms(): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = FFT_SIZE - RMS_SIZE; i < FFT_SIZE; i++) s += this.buf[i] * this.buf[i];
    return Math.sqrt(s / RMS_SIZE);
  }

  private gate() {
    return this.noiseFloor * (3.2 / this.config.sensitivity);
  }

  private tick() {
    if (!this.analyser || !this.ctx) return;
    const now = performance.now();
    const rms = this.rms(); // also fills this.buf
    const gate = this.gate();
    const level = Math.min(1, Math.sqrt(rms) * 3);
    if (Math.abs(level - this.state.level) > 0.02) this.set({ level, gate: Math.min(1, Math.sqrt(gate) * 3) });

    // Onset: energy jumps above the decaying envelope.
    const rising = rms > gate && rms > this.env * 1.45 + gate * 0.3;
    this.env = Math.max(rms, this.env * 0.93);

    if (this.config.mode === 'mono') {
      this.tickMono(now, rms, gate, rising);
      return;
    }

    if (rising && now - this.lastOnset > MIN_ONSET_GAP_MS && !this.pendingAnalysis) {
      this.lastOnset = now;
      this.preOnsetSpectrum = this.lastSpectrum;
      this.peakRms = rms;
      this.pendingAnalysis = now + ANALYZE_DELAY_MS;
    }
    if (this.pendingAnalysis) this.peakRms = Math.max(this.peakRms, rms);
    if (this.pendingAnalysis && now >= this.pendingAnalysis) {
      this.pendingAnalysis = 0;
      this.analysePoly(now);
    } else if (now - this.lastOnset > 40) {
      // Keep a recent "before" spectrum (cheap enough every ~100 ms).
      if (!this.lastSpectrum || now - this.lastEmit > 100) {
        this.lastSpectrum = magnitudeSpectrum(this.buf.slice());
        this.lastEmit = now;
      }
    }
    // Release when the sound has died away.
    if (this.held.length && rms < Math.max(gate, this.peakRms * 0.12)) this.releaseHeld();
  }

  private analysePoly(now: number) {
    const mag = magnitudeSpectrum(this.buf.slice());
    // Use only the energy that is new since the attack.
    if (this.preOnsetSpectrum) {
      const pre = this.preOnsetSpectrum;
      for (let i = 0; i < mag.length; i++) mag[i] = Math.max(0, mag[i] - pre[i] * 0.9);
    }
    const sr = this.ctx!.sampleRate;
    const expected = this.context.expected?.() ?? [];
    const ignore = this.context.ignore?.();
    let notes: number[];
    if (expected.length) notes = detectGuided(mag, sr, expected, { sensitivity: this.config.sensitivity, ignore });
    else notes = detectPolyphonic(mag, sr, 4, 0.38 / this.config.sensitivity).filter((p) => !ignore?.has(p));
    this.lastSpectrum = null;
    this.emit(notes, now);
  }

  private tickMono(now: number, rms: number, gate: number, rising: boolean) {
    if (rms < gate) {
      this.monoCandidate = { pitch: -1, frames: 0 };
      if (this.held.length && rms < gate * 0.8) this.releaseHeld();
      return;
    }
    const frame = this.buf.subarray(FFT_SIZE - YIN_SIZE);
    const r = yin(frame, this.ctx!.sampleRate, 0.2);
    if (!r || r.clarity < 0.8) return;
    const p = freqToNearestPitch(r.freq);
    if (p < MIC_MIN || p > MIC_MAX) return;
    if (p === this.monoCandidate.pitch) this.monoCandidate.frames++;
    else this.monoCandidate = { pitch: p, frames: 1 };
    const isNew = this.held[0] !== p || (rising && now - this.lastOnset > MIN_ONSET_GAP_MS);
    if (this.monoCandidate.frames >= 2 && isNew) {
      if (this.context.ignore?.().has(p)) return;
      this.lastOnset = now;
      this.peakRms = rms;
      this.emit([p], now);
    }
  }

  private emit(notes: number[], now: number) {
    this.releaseHeld();
    const vel = Math.max(30, Math.min(120, Math.round(Math.sqrt(this.peakRms) * 300)));
    const time = now - this.config.latencyMs;
    for (const p of notes) {
      inputBus.emit({ type: 'noteon', pitch: p, velocity: vel, source: 'mic', time });
      this.held.push(p);
    }
    if (notes.length) this.set({ lastNotes: notes });
  }

  private releaseHeld() {
    for (const p of this.held) inputBus.noteOff(p, 'mic');
    this.held = [];
  }
}

export const mic = new MicManager();
