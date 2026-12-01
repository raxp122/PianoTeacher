import { MicAnalyzer } from '../audio/micAnalyzer';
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
  /** Extra delay compensation (ms) on top of the measured analysis delay. */
  latencyMs: number;
}

interface Context {
  /** Notes the practice engine expects now (enables guided detection). */
  expected?: () => number[];
  /** Notes the app itself is playing (so they are not heard as yours). */
  ignore?: () => Set<number>;
}

type Listener = (s: MicState) => void;

/** Streams raw microphone samples to the main thread in contiguous blocks. */
const WORKLET = `
class PtTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(1024); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('pt-tap', PtTap);
`;

/**
 * Microphone input. Audio goes through an AudioWorklet (or a
 * ScriptProcessor fallback) into MicAnalyzer, which finds note onsets and
 * pitches; notes are then published on the input bus like MIDI notes, with
 * their real start time so rhythm scoring compensates the analysis delay.
 */
class MicManager {
  state: MicState = { status: 'off', level: 0, gate: 0, lastNotes: [] };
  config: MicConfig = { mode: 'poly', sensitivity: 1, latencyMs: 20 };
  private listeners = new Set<Listener>();
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private analyzer: MicAnalyzer | null = null;
  private context: Context = {};
  private levelAcc = 0;
  private levelN = 0;
  private lastMeter = 0;

  get supported() {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  get active() {
    return this.stream !== null;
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
    if (this.analyzer) {
      this.analyzer.opts.mode = this.config.mode;
      this.analyzer.opts.sensitivity = this.config.sensitivity;
    }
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
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      this.set({ status: (e as Error).name === 'NotAllowedError' ? 'denied' : 'error' });
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.analyzer = new MicAnalyzer({
      sampleRate: ctx.sampleRate,
      mode: this.config.mode,
      sensitivity: this.config.sensitivity,
      expected: () => this.context.expected?.() ?? [],
      ignore: () => this.context.ignore?.() ?? new Set(),
    });
    const src = ctx.createMediaStreamSource(this.stream);
    const onBlock = (block: Float32Array) => this.process(block);
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'pt-tap', { numberOfInputs: 1, numberOfOutputs: 0 });
      node.port.onmessage = (e: MessageEvent<Float32Array>) => onBlock(e.data);
      src.connect(node);
      this.nodes = [src, node];
    } catch {
      // Older browsers: ScriptProcessor (deprecated but widely supported).
      const sp = ctx.createScriptProcessor(1024, 1, 1);
      sp.onaudioprocess = (e) => onBlock(new Float32Array(e.inputBuffer.getChannelData(0)));
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(sp).connect(mute).connect(ctx.destination);
      this.nodes = [src, sp, mute];
    }
    this.calibrate();
  }

  stop() {
    this.nodes.forEach((n) => n.disconnect());
    this.nodes = [];
    for (const p of this.heldNotes) inputBus.noteOff(p, 'mic');
    this.heldNotes.clear();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
    this.analyzer = null;
    this.set({ status: 'off', level: 0 });
  }

  /** Measure background noise for ~1.2 s. Stay quiet! */
  calibrate() {
    if (!this.analyzer) return;
    this.analyzer.calibrate(1.2);
    this.set({ status: 'calibrating' });
  }

  private heldNotes = new Set<number>();
  private onStamp: Record<number, number> = {};

  private process(block: Float32Array) {
    const an = this.analyzer;
    const ctx = this.ctx;
    if (!an || !ctx) return;
    const wasCalibrating = an.calibrating;
    const events = an.push(block);
    if (wasCalibrating && !an.calibrating) this.set({ status: 'on' });

    // Level meter (~20 updates/s).
    let s = 0;
    for (let i = 0; i < block.length; i++) s += block[i] * block[i];
    this.levelAcc += s;
    this.levelN += block.length;
    const now = performance.now();
    if (now - this.lastMeter > 50) {
      const rms = Math.sqrt(this.levelAcc / Math.max(1, this.levelN));
      this.levelAcc = this.levelN = 0;
      this.lastMeter = now;
      this.set({ level: Math.min(1, Math.sqrt(rms) * 3), gate: Math.min(1, Math.sqrt(an.noiseRms * 2.5) * 3) });
    }

    if (!events.length) return;
    // Real start time of each note: the analyser knows how many samples ago it began.
    const baseLatency = (ctx.baseLatency || 0) * 1000;
    const ons: number[] = [];
    for (const e of events) {
      const ago = ((an.total - e.sample) / an.opts.sampleRate) * 1000;
      const time = now - ago - baseLatency - this.config.latencyMs;
      if (e.type === 'on') {
        if (this.heldNotes.has(e.pitch)) inputBus.noteOff(e.pitch, 'mic');
        inputBus.emit({ type: 'noteon', pitch: e.pitch, velocity: e.velocity, source: 'mic', time });
        this.heldNotes.add(e.pitch);
        ons.push(e.pitch);
        // A mic "key" can't be held: release it shortly so a still-ringing
        // note doesn't look like a wrong key on the keyboard.
        const pitch = e.pitch;
        const stamp = (this.onStamp[pitch] = now);
        window.setTimeout(() => {
          if (this.onStamp[pitch] === stamp && this.heldNotes.delete(pitch)) inputBus.noteOff(pitch, 'mic');
        }, 300);
      } else if (this.heldNotes.has(e.pitch)) {
        inputBus.noteOff(e.pitch, 'mic');
        this.heldNotes.delete(e.pitch);
      }
    }
    if (ons.length) this.set({ lastNotes: ons });
  }
}

export const mic = new MicManager();
