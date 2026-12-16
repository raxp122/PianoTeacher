/**
 * Unified input bus. Every input source (Web MIDI, computer keyboard,
 * on-screen keyboard, microphone) publishes the same events here, so the
 * rest of the app never cares where a note came from.
 */
export type InputSource = 'midi' | 'keyboard' | 'pointer' | 'mic';

export type InputEvent =
  | { type: 'noteon'; pitch: number; velocity: number; source: InputSource; time: number }
  | { type: 'noteoff'; pitch: number; source: InputSource; time: number }
  | { type: 'pedal'; down: boolean; value: number; source: InputSource; time: number };

type Listener = (e: InputEvent) => void;

class InputBus {
  private listeners = new Set<Listener>();
  /** Pitches currently held down, with their velocity. */
  readonly held = new Map<number, number>();
  pedalDown = false;

  /** `first`: hear events before every other listener (used by the app-in-the-middle router). */
  subscribe(fn: Listener, opts: { first?: boolean } = {}): () => void {
    if (opts.first) this.listeners = new Set([fn, ...this.listeners]);
    else this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(e: InputEvent) {
    if (e.type === 'noteon') this.held.set(e.pitch, e.velocity);
    else if (e.type === 'noteoff') this.held.delete(e.pitch);
    else this.pedalDown = e.down;
    for (const l of this.listeners) l(e);
  }

  noteOn(pitch: number, velocity: number, source: InputSource) {
    if (this.held.has(pitch)) return;
    this.emit({ type: 'noteon', pitch, velocity, source, time: performance.now() });
  }

  noteOff(pitch: number, source: InputSource) {
    if (!this.held.has(pitch)) return;
    this.emit({ type: 'noteoff', pitch, source, time: performance.now() });
  }

  pedal(value: number, source: InputSource) {
    const down = value >= 64;
    if (down === this.pedalDown) return;
    this.emit({ type: 'pedal', down, value, source, time: performance.now() });
  }

  releaseAll(source: InputSource) {
    for (const p of [...this.held.keys()]) this.noteOff(p, source);
  }
}

export const inputBus = new InputBus();
