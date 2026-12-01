import { Midi } from '@tonejs/midi';
import { useEffect, useState } from 'react';
import { synth } from '../audio/synth';
import { inputBus, type InputEvent } from '../input/bus';
import { dbAll, dbDelete, dbPut } from './db';

export type RecEvent =
  | { t: number; type: 'on'; pitch: number; velocity: number }
  | { t: number; type: 'off'; pitch: number }
  | { t: number; type: 'pedal'; down: boolean };

export interface Recording {
  id: string;
  name: string;
  createdAt: number;
  durationMs: number;
  events: RecEvent[];
}

type Listener = () => void;
const listeners = new Set<Listener>();
let list: Recording[] | null = null;
const notify = () => listeners.forEach((l) => l());

async function load() {
  try {
    list = await dbAll<Recording>('recordings');
  } catch {
    list = [];
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  notify();
}

export function useRecordings(): Recording[] | null {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    if (list === null) void load();
    return () => { listeners.delete(l); };
  }, []);
  return list;
}

/** Records everything played on the input bus (notes + pedal). */
class Recorder {
  private events: RecEvent[] = [];
  private start = 0;
  private off: (() => void) | null = null;
  private recListeners = new Set<Listener>();

  get recording() {
    return this.off !== null;
  }

  get elapsedMs() {
    return this.recording ? performance.now() - this.start : 0;
  }

  subscribe(l: Listener) {
    this.recListeners.add(l);
    return () => { this.recListeners.delete(l); };
  }

  begin() {
    if (this.recording) return;
    this.events = [];
    this.start = 0;
    this.off = inputBus.subscribe((e: InputEvent) => {
      // The clock starts with the first thing you play.
      if (!this.start) this.start = e.time;
      const t = Math.max(0, e.time - this.start);
      if (e.type === 'noteon') this.events.push({ t, type: 'on', pitch: e.pitch, velocity: e.velocity });
      else if (e.type === 'noteoff') this.events.push({ t, type: 'off', pitch: e.pitch });
      else this.events.push({ t, type: 'pedal', down: e.down });
    });
    this.recListeners.forEach((l) => l());
  }

  /** Stop and save. Returns the recording, or null if nothing was played. */
  async end(name: string): Promise<Recording | null> {
    this.off?.();
    this.off = null;
    this.recListeners.forEach((l) => l());
    if (!this.events.some((e) => e.type === 'on')) return null;
    const last = this.events[this.events.length - 1].t;
    // Close notes still held.
    const held = new Set<number>();
    for (const e of this.events) {
      if (e.type === 'on') held.add(e.pitch);
      else if (e.type === 'off') held.delete(e.pitch);
    }
    for (const p of held) this.events.push({ t: last + 300, type: 'off', pitch: p });
    const rec: Recording = {
      id: `rec-${Date.now().toString(36)}`,
      name,
      createdAt: Date.now(),
      durationMs: last + 300,
      events: this.events,
    };
    await dbPut('recordings', rec);
    await load();
    return rec;
  }
}

export const recorder = new Recorder();

export async function deleteRecording(id: string) {
  await dbDelete('recordings', id);
  await load();
}

export async function renameRecording(rec: Recording, name: string) {
  await dbPut('recordings', { ...rec, name });
  await load();
}

/** Convert a recording to a Standard MIDI File. */
export function recordingToMidi(rec: Recording, bpm = 120): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.name = rec.name;
  const track = midi.addTrack();
  track.name = 'Piano';
  const open = new Map<number, { t: number; v: number }>();
  for (const e of rec.events) {
    if (e.type === 'on') {
      const prev = open.get(e.pitch);
      if (prev) track.addNote({ midi: e.pitch, time: prev.t / 1000, duration: Math.max(0.01, (e.t - prev.t) / 1000), velocity: prev.v / 127 });
      open.set(e.pitch, { t: e.t, v: e.velocity });
    } else if (e.type === 'off') {
      const o = open.get(e.pitch);
      if (!o) continue;
      open.delete(e.pitch);
      track.addNote({ midi: e.pitch, time: o.t / 1000, duration: Math.max(0.01, (e.t - o.t) / 1000), velocity: o.v / 127 });
    } else {
      track.addCC({ number: 64, value: e.down ? 1 : 0, time: e.t / 1000 });
    }
  }
  return midi.toArray();
}

/** Play a recording on the app synth. Returns a stop function. */
export function playRecording(rec: Recording, onEnd: () => void): () => void {
  synth.unlock();
  const timers: number[] = [];
  for (const e of rec.events) {
    timers.push(window.setTimeout(() => {
      if (e.type === 'on') synth.noteOn(e.pitch, e.velocity, `rec:${e.pitch}`);
      else if (e.type === 'off') synth.noteOff(e.pitch, `rec:${e.pitch}`);
      else synth.setSustain(e.down);
    }, e.t));
  }
  timers.push(window.setTimeout(() => { synth.setSustain(false); onEnd(); }, rec.durationMs + 200));
  return () => {
    timers.forEach(clearTimeout);
    synth.allOff();
    synth.setSustain(false);
  };
}

export function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
