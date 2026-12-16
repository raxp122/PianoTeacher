import { harmonyOf, melodyLine, type Harmony } from './arrange';
import { estimateDifficulty } from './difficulty';
import { sortNotes, type PedalEvent, type Song, type SongNote } from './types';

/**
 * Arranger by level: turns any song (a full-band MIDI, a bare melody, a piano score)
 * into a piano arrangement of a chosen difficulty, 1 (easiest) … 5.
 *
 *  1  melody, rhythm rounded to eighths, in the middle of the keyboard; left hand: the root once per bar
 *  2  melody (eighths); left hand: the root at every chord change
 *  3  melody (sixteenths); left hand: root + fifth at every chord change
 *  4  full melody; left hand: broken chord, one note per beat (1-5-8-5); pedal
 *  5  full melody with a second voice on strong beats; left hand: broken chord in eighths; pedal
 *
 * The melody is taken from the track that looks like the tune (name, register, one note at a
 * time), else from the top of the right hand. The harmony comes from the whole original.
 */
export const ARR_LEVELS = [1, 2, 3, 4, 5] as const;

export interface LevelOptions {
  /** Track names of the source MIDI (index → name), to find the melody track. */
  trackNames?: Record<number, string>;
  /** Comfortable left-hand reach in semitones (octave patterns need 12). */
  reachL?: number;
}

export interface LevelResult {
  song: Song;
  /** Level asked for. */
  target: number;
  /** Level estimated for the result. */
  level: number;
  /** Where the melody came from. */
  melodyFrom: 'track' | 'top';
}

const ONSET = 0.035;
const MELODY_NAME = /melod|vocal|voice|voce|canto|lead|sing|tema|tune|solo/i;
const NOT_MELODY_NAME = /bass|basso|drum|batter|pad|string|archi|chord|accord|accomp|rhythm|ritm|organ|left|sinistra/i;

/** Beat times of the whole song (compound metres beat in dotted quarters). */
export function beatTimes(song: Song): number[] {
  const [num, den] = song.timeSignature;
  const perBar = den === 8 && num % 3 === 0 && num > 3 ? num / 3 : num;
  const bars = song.bars.length ? song.bars : [0];
  const out: number[] = [];
  bars.forEach((b, i) => {
    const e = bars[i + 1] ?? Math.max(song.duration, b + (60 / song.bpm) * perBar);
    for (let k = 0; k < perBar; k++) out.push(b + ((e - b) * k) / perBar);
  });
  return out;
}

function clusters(notes: SongNote[]): SongNote[][] {
  const out: SongNote[][] = [];
  for (const n of [...notes].sort((a, b) => a.time - b.time || a.pitch - b.pitch)) {
    const last = out[out.length - 1];
    if (last && n.time - last[0].time <= ONSET) last.push(n);
    else out.push([n]);
  }
  return out;
}

/** Highest note of every onset, monophonic (each note ends when the next starts). */
function skyline(notes: SongNote[]): SongNote[] {
  const tops = clusters(notes).map((c) => c.reduce((a, b) => (b.pitch > a.pitch ? b : a)));
  return tops.map((n, i) => {
    const next = tops[i + 1];
    const end = next ? Math.min(n.time + n.duration, next.time - 0.01) : n.time + n.duration;
    return { ...n, hand: 'R', duration: Math.max(0.05, end - n.time), finger: undefined };
  });
}

/** The tune: the most melody-like track (several tracks), else the top of the right hand. */
export function findMelody(song: Song, names: Record<number, string> = {}): { notes: SongNote[]; from: 'track' | 'top' } {
  const byTrack = new Map<number, SongNote[]>();
  for (const n of song.notes) {
    if (!byTrack.has(n.track)) byTrack.set(n.track, []);
    byTrack.get(n.track)!.push(n);
  }
  if (byTrack.size > 2) {
    let best: { score: number; notes: SongNote[] } | null = null;
    for (const [tr, notes] of byTrack) {
      if (notes.length < 16 || notes.length < song.notes.length * 0.04) continue;
      const cs = clusters(notes);
      const mono = cs.filter((c) => c.length === 1).length / cs.length;
      const mean = notes.reduce((a, n) => a + n.pitch, 0) / notes.length;
      const name = names[tr] ?? '';
      const nameScore = MELODY_NAME.test(name) ? 3 : NOT_MELODY_NAME.test(name) ? -2 : 0;
      const span = notes[notes.length - 1].time - notes[0].time;
      const score = nameScore + 2.5 * mono + (mean >= 60 && mean <= 82 ? 1 : mean < 55 ? -2 : 0) + span / Math.max(1, song.duration);
      if ((mono >= 0.6 || nameScore > 0) && (!best || score > best.score)) best = { score, notes };
    }
    if (best) {
      const line = skyline(best.notes);
      // Fill long gaps (intros, solos) with the top of the right hand.
      const barLen = song.bars.length > 1 ? song.bars[1] - song.bars[0] : (60 / song.bpm) * 4;
      const right = song.notes.filter((n) => n.hand === 'R');
      const fill: SongNote[] = [];
      const edges = [0, ...line.flatMap((n) => [n.time, n.time + n.duration]), song.duration];
      for (let k = 0; k + 1 < edges.length; k += 2) {
        const [a, b] = [edges[k], edges[k + 1]];
        if (b - a > barLen * 1.5) fill.push(...right.filter((n) => n.time >= a + 0.05 && n.time < b - 0.05));
      }
      return { notes: skyline([...line, ...skyline(fill)]), from: 'track' };
    }
  }
  // Top of the right hand, without the moments where only a low accompaniment note sounds there.
  const top = melodyLine(song);
  const sorted = top.map((n) => n.pitch).sort((a, b) => a - b);
  const med = sorted[sorted.length >> 1] ?? 60;
  return { notes: top.filter((n) => n.pitch >= med - 13), from: 'top' };
}

/** Snap onsets to `div` subdivisions of the beat; one note per slot (the highest); legato durations. */
export function quantizeMelody(notes: SongNote[], beats: number[], div: number): SongNote[] {
  if (!beats.length) return notes;
  const slots = new Map<number, SongNote>();
  let bi = 0;
  for (const n of notes) {
    while (bi + 1 < beats.length && beats[bi + 1] <= n.time + 1e-6) bi++;
    const b0 = beats[bi];
    const b1 = beats[bi + 1] ?? b0 + (bi > 0 ? b0 - beats[bi - 1] : 0.5);
    const step = (b1 - b0) / div;
    const k = Math.round((n.time - b0) / step);
    const t = b0 + k * step;
    const key = Math.round(t * 1000);
    const prev = slots.get(key);
    if (!prev || n.pitch > prev.pitch) slots.set(key, { ...n, time: t });
  }
  const out = [...slots.values()].sort((a, b) => a.time - b.time);
  return out.map((n, i) => {
    const next = out[i + 1];
    const end = Math.min(n.time + Math.max(n.duration, 0.05), next ? next.time - 0.02 : Infinity);
    return { ...n, duration: Math.max(0.08, end - n.time) };
  });
}

/** Drop very short ornaments (grace notes, trills) shorter than `minLen` s before the next note. */
function dropOrnaments(notes: SongNote[], minLen: number): SongNote[] {
  return notes.filter((n, i) => {
    const next = notes[i + 1];
    return !next || next.time - n.time >= minLen || n.duration >= minLen * 2;
  });
}

/** Move the whole melody by octaves so most of it sits around the middle of the keyboard. */
function centre(notes: SongNote[], lo: number, hi: number): SongNote[] {
  if (!notes.length) return notes;
  const sorted = notes.map((n) => n.pitch).sort((a, b) => a - b);
  const med = sorted[sorted.length >> 1];
  let shift = 0;
  while (med + shift > hi) shift -= 12;
  while (med + shift < lo) shift += 12;
  return shift ? notes.map((n) => ({ ...n, pitch: n.pitch + shift })) : notes;
}

/** Pitch of a pitch class in [lo, lo+11]. */
const place = (pc: number, lo: number) => lo + ((pc - lo) % 12 + 12) % 12;

/** Harmony in force at time t. */
function chordAt(h: Harmony[], t: number): Harmony | null {
  let found: Harmony | null = null;
  for (const x of h) { if (x.start <= t + 1e-6) found = x; else break; }
  return found;
}

interface Built { notes: SongNote[]; pedal: PedalEvent[] }

function leftHand(song: Song, level: number, beats: number[], harmony: Harmony[], reachL: number): Built {
  const notes: SongNote[] = [];
  const pedal: PedalEvent[] = [];
  const L = (pitch: number, time: number, duration: number): SongNote =>
    ({ pitch, time, duration: Math.max(0.1, duration), velocity: 58, hand: 'L', track: 1 });
  const lo = level <= 2 ? 43 : 36; // G2 for the easy levels, C2 when patterns climb
  if (level === 1) {
    // One root per bar, the chord in force on the downbeat.
    const bars = song.bars.length ? song.bars : [0];
    bars.forEach((b, i) => {
      const e = bars[i + 1] ?? song.duration;
      const c = chordAt(harmony, b);
      if (c && e - b > 0.1) notes.push(L(place(c.root, lo), b, e - b - 0.03));
    });
    return { notes, pedal };
  }
  for (const c of harmony) {
    const root = place(c.root, lo);
    const fifth = root + ((c.fifth - c.root + 12) % 12);
    const third = root + ((c.third - c.root + 12) % 12);
    const len = c.end - c.start;
    if (level === 2) { notes.push(L(root, c.start, len - 0.03)); continue; }
    if (level === 3) { notes.push(L(root, c.start, len - 0.03), L(fifth, c.start, len - 0.03)); continue; }
    // 4 and 5: broken chord on the beats (4) or on eighths (5).
    const top = reachL >= 12 ? root + 12 : third + 12 - (third + 12 - root > reachL ? 12 : 0);
    const pattern = [root, fifth, top, fifth];
    const inSeg = beats.filter((b) => b >= c.start - 1e-6 && b < c.end - 1e-6);
    if (!inSeg.length) inSeg.push(c.start);
    let k = 0;
    inSeg.forEach((b, j) => {
      const next = inSeg[j + 1] ?? c.end;
      if (level === 4) { notes.push(L(pattern[k++ % 4], b, next - b - 0.02)); return; }
      const mid = (b + next) / 2;
      notes.push(L(pattern[k++ % 4], b, mid - b - 0.02), L(pattern[k++ % 4], mid, next - mid - 0.02));
    });
    pedal.push({ time: c.start + 0.06, down: true }, { time: Math.max(c.start + 0.1, c.end - 0.02), down: false });
  }
  return { notes, pedal };
}

/** Level 5: a chord tone a third to a sixth under the melody on the strong beats. */
function secondVoice(melody: SongNote[], harmony: Harmony[], strong: number[]): SongNote[] {
  const out: SongNote[] = [];
  for (const m of melody) {
    if (!strong.some((s) => Math.abs(s - m.time) < 0.03)) continue;
    const c = chordAt(harmony, m.time);
    if (!c) continue;
    const pcs = [c.root, c.third, c.fifth];
    for (let d = 3; d <= 9; d++) {
      if (pcs.includes(((m.pitch - d) % 12 + 12) % 12)) { out.push({ ...m, pitch: m.pitch - d, velocity: 62 }); break; }
    }
  }
  return out;
}

/** Keep the left hand below the melody: move clashing notes down an octave (or drop them). */
function underMelody(left: SongNote[], melody: SongNote[]): SongNote[] {
  return left.flatMap((n) => {
    const over = melody.filter((m) => m.time < n.time + n.duration && m.time + m.duration > n.time);
    const low = Math.min(...over.map((m) => m.pitch), 127);
    let p = n.pitch;
    while (p >= low - 2 && p - 12 >= 28) p -= 12;
    return p >= low ? [] : [{ ...n, pitch: p }];
  });
}

export function arrangeLevel(song: Song, target: number, opts: LevelOptions = {}): LevelResult {
  const level = Math.max(1, Math.min(5, Math.round(target)));
  const beats = beatTimes(song);
  const beatLen = beats.length > 1 ? beats[1] - beats[0] : 60 / song.bpm;
  const found = findMelody(song, opts.trackNames);
  const harmony = harmonyOf(song);

  let melody = dropOrnaments(found.notes, beatLen / 8);
  if (level <= 2) melody = quantizeMelody(melody, beats, 2);
  else if (level === 3) melody = quantizeMelody(melody, beats, 4);
  // Easy levels: each note lasts until the next one (up to two beats) — no tiny rests to read.
  if (level <= 3) {
    melody = melody.map((n, i) => {
      const next = melody[i + 1];
      const until = next ? next.time - 0.02 : n.time + n.duration;
      return { ...n, duration: Math.max(n.duration, Math.min(until - n.time, 2 * beatLen)) };
    });
  }
  melody = centre(melody, level <= 2 ? 64 : 62, level <= 2 ? 74 : 79).map((n) => ({ ...n, hand: 'R', velocity: 84, finger: undefined }));

  const lh = leftHand(song, level, beats, harmony, opts.reachL ?? 13);
  const strong = song.bars.flatMap((b, i) => {
    const e = song.bars[i + 1] ?? song.duration;
    return song.timeSignature[0] % 2 === 0 ? [b, (b + e) / 2] : [b];
  });
  const extra = level === 5 ? secondVoice(melody, harmony, strong) : [];
  const right = [...melody, ...extra];
  const notes = sortNotes([...right, ...underMelody(lh.notes, melody)]);
  const out: Song = { ...song, notes, pedal: lh.pedal, level };
  const est = estimateDifficulty(out).level;
  return { song: { ...out, level: est }, target: level, level: est, melodyFrom: found.from };
}
