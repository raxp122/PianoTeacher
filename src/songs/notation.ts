import { sortNotes, type Hand, type PedalEvent, type Song, type SongNote } from './types';

/**
 * Tiny text notation for the built-in library.
 *  - Note:   C4  F#3  Bb5   (octave: C4 = middle C = MIDI 60)
 *  - Chord:  C3+E3+G3
 *  - Rest:   r
 *  - Length after '/': w h q e s (whole…sixteenth), dots allowed: q. h..
 *            or a number of quarters: /1.5
 *  - Finger: append @n to a note, e.g. E4@3
 *  - Bars:   '|' is ignored (just for readability)
 * Default length is the previous one (starts with q).
 */
const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LEN: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

export function parsePitch(tok: string): number {
  const m = /^([A-G])([#b]*)(-?\d)$/.exec(tok);
  if (!m) throw new Error(`Bad pitch "${tok}"`);
  let p = STEP[m[1]] + (Number(m[3]) + 1) * 12;
  for (const c of m[2]) p += c === '#' ? 1 : -1;
  return p;
}

function parseLength(s: string): number {
  if (/^\d/.test(s)) return Number(s);
  const base = LEN[s[0]];
  if (base === undefined) throw new Error(`Bad length "${s}"`);
  let len = base;
  let add = base;
  for (const c of s.slice(1)) {
    if (c !== '.') throw new Error(`Bad length "${s}"`);
    add /= 2;
    len += add;
  }
  return len;
}

export interface ParsedNote {
  pitch: number;
  beat: number;
  beats: number;
  finger?: number;
}

/** Parse one voice into notes with positions in quarter-note beats. */
export function parseVoice(src: string, startBeat = 0): { notes: ParsedNote[]; end: number } {
  const notes: ParsedNote[] = [];
  let beat = startBeat;
  let len = 1;
  for (const raw of src.split(/\s+/)) {
    if (!raw || raw === '|') continue;
    const [head, l] = raw.split('/');
    if (l) len = parseLength(l);
    if (head !== 'r') {
      for (const part of head.split('+')) {
        const [p, f] = part.split('@');
        notes.push({ pitch: parsePitch(p), beat, beats: len, finger: f ? Number(f) : undefined });
      }
    }
    beat += len;
  }
  return { notes, end: beat };
}

export interface SongSpec {
  id: string;
  title: string;
  composer?: string;
  level: number;
  bpm: number;
  /** Time signature, e.g. [3, 4] or [3, 8]. */
  time: [number, number];
  /** Length of the pickup (anacrusis) in quarter beats. */
  pickup?: number;
  R: string[];
  L: string[];
  /** 'bar' = pedal down on every bar (released just before the next). */
  pedal?: 'bar' | 'half-bar';
  tags?: string[];
}

export function buildSong(spec: SongSpec): Song {
  const spb = 60 / spec.bpm;
  const notes: SongNote[] = [];
  let endBeat = 0;
  for (const hand of ['R', 'L'] as Hand[]) {
    spec[hand].forEach((voice) => {
      const { notes: ns, end } = parseVoice(voice);
      endBeat = Math.max(endBeat, end);
      for (const n of ns) {
        notes.push({
          pitch: n.pitch,
          time: n.beat * spb,
          duration: n.beats * spb * 0.95,
          velocity: 80,
          hand,
          track: hand === 'R' ? 0 : 1,
          finger: n.finger,
        });
      }
    });
  }
  const barBeats = (spec.time[0] * 4) / spec.time[1];
  const pickup = spec.pickup ?? 0;
  const bars: number[] = [0];
  for (let b = pickup > 0 ? pickup : barBeats; b < endBeat - 1e-6; b += barBeats) bars.push(b * spb);
  const pedal: PedalEvent[] = [];
  if (spec.pedal) {
    const step = spec.pedal === 'bar' ? barBeats : barBeats / 2;
    for (let b = pickup; b < endBeat - 1e-6; b += step) {
      pedal.push({ time: b * spb + 0.08, down: true });
      pedal.push({ time: Math.min(endBeat, b + step) * spb - 0.03, down: false });
    }
  }
  return {
    id: spec.id,
    title: spec.title,
    composer: spec.composer,
    level: spec.level,
    source: 'builtin',
    notes: sortNotes(notes),
    pedal,
    bars,
    duration: endBeat * spb,
    bpm: spec.bpm,
    timeSignature: spec.time,
    tags: spec.tags,
  };
}
