import { inputBus } from './bus';

export interface MidiPort {
  id: string;
  name: string;
}

export interface MidiState {
  supported: boolean;
  status: 'idle' | 'requesting' | 'ready' | 'denied' | 'unsupported';
  inputs: MidiPort[];
  outputs: MidiPort[];
}

type StateListener = (s: MidiState) => void;

/** Thin wrapper around the Web MIDI API (Chrome / Edge / Opera / Android). */
class MidiManager {
  private access: MIDIAccess | null = null;
  private listeners = new Set<StateListener>();
  private outputId: string | null = null;
  state: MidiState = {
    supported: typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator,
    status: 'idle',
    inputs: [],
    outputs: [],
  };

  subscribe(fn: StateListener) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(partial: Partial<MidiState>) {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) l(this.state);
  }

  async connect() {
    if (!this.state.supported) {
      this.set({ status: 'unsupported' });
      return;
    }
    if (this.access) return;
    this.set({ status: 'requesting' });
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.access.onstatechange = () => this.refresh();
      this.refresh();
      this.set({ status: 'ready' });
    } catch {
      this.set({ status: 'denied' });
    }
  }

  private refresh() {
    if (!this.access) return;
    const inputs: MidiPort[] = [];
    this.access.inputs.forEach((input) => {
      inputs.push({ id: input.id, name: input.name ?? 'MIDI input' });
      // Listen on every input: simpler for the user than picking one.
      input.onmidimessage = (msg) => this.handle(msg);
    });
    const outputs: MidiPort[] = [];
    this.access.outputs.forEach((o) => outputs.push({ id: o.id, name: o.name ?? 'MIDI output' }));
    this.set({ inputs, outputs });
  }

  private handle(msg: MIDIMessageEvent) {
    const data = msg.data;
    if (!data || data.length < 2) return;
    const cmd = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data[2] ?? 0;
    if (cmd === 0x90 && d2 > 0) inputBus.noteOn(d1, d2, 'midi');
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) inputBus.noteOff(d1, 'midi');
    else if (cmd === 0xb0 && d1 === 64) inputBus.pedal(d2, 'midi');
  }

  setOutput(id: string | null) {
    this.outputId = id;
  }

  private output(): MIDIOutput | null {
    if (!this.access || !this.outputId) return null;
    return this.access.outputs.get(this.outputId) ?? null;
  }

  get hasOutput() {
    return this.output() !== null;
  }

  /** Play a note on the piano, optionally `delayMs` from now (timestamped, sample-accurate). */
  send(pitch: number, velocity: number, durationMs: number, channel = 0, delayMs = 0) {
    const out = this.output();
    if (!out) return;
    const at = performance.now() + Math.max(0, delayMs);
    out.send([0x90 | channel, pitch, Math.max(1, Math.min(127, velocity))], delayMs > 0 ? at : undefined);
    out.send([0x80 | channel, pitch, 0], at + durationMs);
  }

  /** Send raw bytes to the piano right away (no-op without an output). */
  sendNow(data: number[]) {
    this.output()?.send(data);
  }

  /** Send a control change (e.g. 64 = sustain pedal) to the piano. */
  sendCC(controller: number, value: number, channel = 0) {
    this.output()?.send([0xb0 | channel, controller, value]);
  }

  /** Select a voice on the piano (MIDI program change). */
  programChange(program: number, channel = 0) {
    this.output()?.send([0xc0 | channel, Math.max(0, Math.min(127, program))]);
  }

  allNotesOff() {
    const out = this.output();
    if (!out) return;
    // Drop notes already scheduled ahead, then silence what's sounding.
    (out as MIDIOutput & { clear?: () => void }).clear?.();
    for (let ch = 0; ch < 16; ch++) out.send([0xb0 | ch, 123, 0]);
  }
}

export const midi = new MidiManager();
