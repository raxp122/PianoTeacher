import { inputBus, type InputEvent } from '../input/bus';
import { midi } from '../input/midi';

/**
 * "App in the middle": the piano's keys are disconnected from its own sound (Local Control
 * off, MIDI CC 122) and the app plays them back through MIDI, after deciding what should sound.
 * With no route, every key sounds as usual; a route can silence a key (wrong note) or turn it
 * into other notes (easy play). Local Control is always switched back on when this stops.
 */
export type Route = (pitch: number, velocity: number) => number[];

/** Panel voice channel: what you play sounds with the voice chosen on the piano. */
const CH = 0;

class Thru {
  private on = false;
  private route: Route | null = null;
  /** Key held → notes it is sounding. */
  private sounding = new Map<number, number[]>();
  private offBus: (() => void) | null = null;

  get active() { return this.on; }

  /** Switch Local Control off and start echoing the keys (needs a MIDI output). */
  enable() {
    if (this.on || !midi.hasOutput) return;
    midi.sendNow([0xb0 | CH, 122, 0]);
    this.on = true;
    this.offBus = inputBus.subscribe((e) => this.handle(e), { first: true });
  }

  /** Release every echoed note and give the keys back to the piano. */
  disable() {
    if (!this.on) return;
    for (const ps of this.sounding.values()) for (const p of ps) midi.sendNow([0x80 | CH, p, 0]);
    this.sounding.clear();
    midi.sendNow([0xb0 | CH, 64, 0]);
    midi.sendNow([0xb0 | CH, 122, 127]);
    this.on = false;
    this.offBus?.();
    this.offBus = null;
  }

  /** Decide what each key plays (null = every key plays itself). */
  setRoute(fn: Route | null) { this.route = fn; }

  /** The notes a held key is sounding (after routing), or null if it isn't. */
  soundedFor(pitch: number): number[] | null { return this.sounding.get(pitch) ?? null; }

  private handle(e: InputEvent) {
    if (e.source !== 'midi') return;
    if (e.type === 'pedal') { midi.sendNow([0xb0 | CH, 64, e.value]); return; }
    if (e.type === 'noteon') {
      const out = this.route ? this.route(e.pitch, e.velocity) : [e.pitch];
      this.sounding.set(e.pitch, out);
      for (const p of out) midi.sendNow([0x90 | CH, p, Math.max(1, Math.min(127, e.velocity))]);
      return;
    }
    const out = this.sounding.get(e.pitch);
    this.sounding.delete(e.pitch);
    // A note still held through another key keeps sounding.
    const still = new Set([...this.sounding.values()].flat());
    // A key pressed before the app took over: release it anyway.
    for (const p of out ?? [e.pitch]) if (!still.has(p)) midi.sendNow([0x80 | CH, p, 0]);
  }
}

export const thru = new Thru();
