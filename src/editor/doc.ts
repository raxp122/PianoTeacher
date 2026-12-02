import { Midi } from '@tonejs/midi';
import type { Hand, Song } from '../songs/types';

/** A note in the editor, in beats (quarter notes). */
export interface EdNote {
  id: number;
  pitch: number;
  start: number;
  dur: number;
  vel: number;
  hand: Hand;
}

export interface EditorDoc {
  title: string;
  bpm: number;
  timeSig: [number, number];
  notes: EdNote[];
}

let nextId = 1;
export const newId = () => nextId++;

export function emptyDoc(title: string): EditorDoc {
  return { title, bpm: 90, timeSig: [4, 4], notes: [] };
}

/** Beats per bar for a time signature (quarter-note beats). */
export const barBeats = (ts: [number, number]) => (ts[0] * 4) / ts[1];

export function docLengthBeats(d: EditorDoc): number {
  const end = Math.max(0, ...d.notes.map((n) => n.start + n.dur));
  const bar = barBeats(d.timeSig);
  return Math.max(bar * 8, Math.ceil(end / bar + 2) * bar);
}

export function snap(beat: number, grid: number): number {
  return Math.round(beat / grid) * grid;
}

/** Convert a playable Song (seconds) into an editor document (beats). */
export function docFromSong(song: Song, title = song.title): EditorDoc {
  const spb = 60 / song.bpm;
  return {
    title,
    bpm: song.bpm,
    timeSig: song.timeSignature,
    notes: song.notes.map((n) => ({
      id: newId(),
      pitch: n.pitch,
      start: +(n.time / spb).toFixed(4),
      dur: Math.max(0.05, +(n.duration / spb).toFixed(4)),
      vel: n.velocity,
      hand: n.hand,
    })),
  };
}

/** Standard MIDI file with one track per hand (named so import keeps the hands). */
export function docToMidi(d: EditorDoc): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(d.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: d.timeSig });
  midi.header.name = d.title;
  const spb = 60 / d.bpm;
  for (const hand of ['R', 'L'] as Hand[]) {
    const tr = midi.addTrack();
    tr.name = hand === 'R' ? 'Right hand' : 'Left hand';
    for (const n of d.notes.filter((x) => x.hand === hand)) {
      tr.addNote({ midi: n.pitch, time: n.start * spb, duration: n.dur * spb, velocity: n.vel / 127 });
    }
  }
  return midi.toArray();
}

/** Note under (beat, pitch), topmost = last added. */
export function noteAt(d: EditorDoc, beat: number, pitch: number): EdNote | undefined {
  for (let i = d.notes.length - 1; i >= 0; i--) {
    const n = d.notes[i];
    if (n.pitch === pitch && beat >= n.start && beat < n.start + n.dur) return n;
  }
  return undefined;
}

/** Simple undo/redo history of documents. */
export class History {
  private past: EditorDoc[] = [];
  private future: EditorDoc[] = [];
  push(d: EditorDoc) {
    this.past.push(structuredClone(d));
    if (this.past.length > 200) this.past.shift();
    this.future = [];
  }
  undo(current: EditorDoc): EditorDoc | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(structuredClone(current));
    return prev;
  }
  redo(current: EditorDoc): EditorDoc | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(structuredClone(current));
    return next;
  }
}
