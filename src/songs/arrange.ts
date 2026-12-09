import { Midi } from '@tonejs/midi';
import type { Hand, PedalEvent, Song, SongNote } from './types';
import { sortNotes } from './types';

/** Easier versions that can be made from any song. */
export type ArrangeKind = 'melody' | 'melodyBass' | 'melodyChords' | 'simplified';
export const ARRANGE_KINDS: ArrangeKind[] = ['melody', 'melodyBass', 'melodyChords', 'simplified'];

/** Notes starting within this window (s) count as one chord. */
const ONSET = 0.035;

/** Group notes (sorted by time) into chords by onset. */
function clusters(notes: SongNote[]): SongNote[][] {
  const out: SongNote[][] = [];
  for (const n of [...notes].sort((a, b) => a.time - b.time || a.pitch - b.pitch)) {
    const last = out[out.length - 1];
    if (last && n.time - last[0].time <= ONSET) last.push(n);
    else out.push([n]);
  }
  return out;
}

/** Top line of the right hand (or of everything if there is no right hand), one note at a time. */
export function melodyLine(song: Song): SongNote[] {
  const right = song.notes.filter((n) => n.hand === 'R');
  const src = right.length ? right : song.notes;
  const tops = clusters(src).map((c) => c.reduce((a, b) => (b.pitch > a.pitch ? b : a)));
  // Monophonic: a note ends when the next one starts.
  return tops.map((n, i) => {
    const next = tops[i + 1];
    const end = next ? Math.min(n.time + n.duration, next.time - 0.01) : n.time + n.duration;
    return { ...n, hand: 'R' as Hand, duration: Math.max(0.05, end - n.time), finger: undefined };
  });
}

const QUALITIES = [
  { iv: [0, 4, 7], penalty: 0 },
  { iv: [0, 3, 7], penalty: 0.02 },
  { iv: [0, 3, 6], penalty: 0.12 },
];

export interface Harmony { start: number; end: number; root: number; third: number; fifth: number }

/** Best-fitting triad for pitch-class weights (null when nothing sounds). */
export function chooseTriad(w: number[], bassPc: number | null): { root: number; iv: number[] } | null {
  const total = w.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let best: { root: number; iv: number[] } | null = null;
  let bestScore = -Infinity;
  for (let root = 0; root < 12; root++) {
    for (const q of QUALITIES) {
      const pcs = q.iv.map((i) => (root + i) % 12);
      const inside = pcs.reduce((a, pc, k) => a + w[pc] * (k === 0 ? 1.2 : 1), 0);
      const outside = total - pcs.reduce((a, pc) => a + w[pc], 0);
      const score = inside - 0.6 * outside + (bassPc === root ? 0.35 * total : 0) - q.penalty * total;
      if (score > bestScore) { bestScore = score; best = { root, iv: q.iv }; }
    }
  }
  return best;
}

/** One chord per bar, or per half bar when the harmony changes in the middle. */
export function harmonyOf(song: Song): Harmony[] {
  const bars = song.bars.length ? song.bars : [0];
  const segs: [number, number][] = [];
  const beats = song.timeSignature[0];
  bars.forEach((b, i) => {
    const e = bars[i + 1] ?? song.duration;
    if (e - b < 0.05) return;
    if (beats >= 4 && beats % 2 === 0) { const m = (b + e) / 2; segs.push([b, m], [m, e]); } else segs.push([b, e]);
  });
  const chordFor = ([s, e]: [number, number]) => {
    const w = new Array(12).fill(0);
    let bass: SongNote | null = null;
    for (const n of song.notes) {
      const ov = Math.min(e, n.time + n.duration) - Math.max(s, n.time);
      if (ov <= 0) continue;
      w[n.pitch % 12] += ov * (n.time >= s - ONSET ? 1 : 0.6);
      if (!bass || n.pitch < bass.pitch) bass = n;
    }
    return chooseTriad(w, bass ? bass.pitch % 12 : null);
  };
  const out: Harmony[] = [];
  for (const seg of segs) {
    const c = chordFor(seg);
    if (!c) continue;
    const h = { start: seg[0], end: seg[1], root: c.root, third: (c.root + c.iv[1]) % 12, fifth: (c.root + c.iv[2]) % 12 };
    const last = out[out.length - 1];
    if (last && last.root === h.root && last.third === h.third && Math.abs(last.end - h.start) < 1e-6) last.end = h.end;
    else out.push(h);
  }
  return out;
}

/** Pitch of a pitch class in [lo, lo+11]. */
const place = (pc: number, lo: number) => lo + ((pc - lo) % 12 + 12) % 12;

function leftHand(song: Song, melody: SongNote[], chords: boolean): SongNote[] {
  const out: SongNote[] = [];
  for (const h of harmonyOf(song)) {
    const root = place(h.root, 41); // F2..E3
    const dur = Math.max(0.1, h.end - h.start - 0.02);
    const mk = (pitch: number): SongNote => ({ pitch, time: h.start, duration: dur, velocity: 64, hand: 'L', track: 1 });
    if (!chords) { out.push(mk(root)); continue; }
    // Close root-position triad, kept below the melody.
    let tri = [root, root + ((h.third - h.root + 12) % 12), root + ((h.fifth - h.root + 12) % 12)];
    const melLow = Math.min(...melody.filter((m) => m.time < h.end && m.time + m.duration > h.start).map((m) => m.pitch), 127);
    if (tri[2] >= melLow && tri[0] - 12 >= 33) tri = tri.map((p) => p - 12);
    tri.forEach((p) => out.push(mk(p)));
  }
  return out;
}

/** Thin chords to two notes per hand, drop doublings and grace notes. */
function simplify(song: Song): SongNote[] {
  const grace = Math.min(0.09, (60 / song.bpm) / 8);
  const out: SongNote[] = [];
  for (const hand of ['R', 'L'] as Hand[]) {
    const notes = song.notes.filter((n) => n.hand === hand && n.duration >= grace);
    for (const c of clusters(notes)) {
      // One note per pitch class (octave doublings out), keeping the outer voice.
      const byPc = new Map<number, SongNote>();
      const ordered = [...c].sort((a, b) => (hand === 'R' ? b.pitch - a.pitch : a.pitch - b.pitch));
      for (const n of ordered) if (!byPc.has(n.pitch % 12)) byPc.set(n.pitch % 12, n);
      const kept = [...byPc.values()];
      const outer = kept[0];
      const second = kept.slice(1).find((n) => Math.abs(n.pitch - outer.pitch) <= 9);
      out.push(outer);
      if (second) out.push(second);
    }
  }
  return out;
}

/** Build an easier version of a song. */
export function arrange(song: Song, kind: ArrangeKind): Song {
  const melody = melodyLine(song);
  let notes: SongNote[];
  let pedal: PedalEvent[] = [];
  if (kind === 'melody') notes = melody;
  else if (kind === 'simplified') { notes = simplify(song); pedal = song.pedal; }
  else notes = [...melody, ...leftHand(song, melody, kind === 'melodyChords')];
  return {
    ...song,
    notes: sortNotes(notes.map((n) => ({ ...n, finger: undefined }))),
    pedal,
    level: Math.max(1, song.level - (kind === 'simplified' ? 1 : 2)),
  };
}

/** Standard MIDI file of a song (one track per hand, pedal included). */
export function songToMidi(song: Song, title: string): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(song.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: song.timeSignature });
  midi.header.name = title;
  for (const hand of ['R', 'L'] as Hand[]) {
    const tr = midi.addTrack();
    tr.name = hand === 'R' ? 'Right hand' : 'Left hand';
    for (const n of song.notes.filter((x) => x.hand === hand)) {
      tr.addNote({ midi: n.pitch, time: n.time, duration: n.duration, velocity: n.velocity / 127 });
    }
    if (hand === 'R') for (const p of song.pedal) tr.addCC({ number: 64, time: p.time, value: p.down ? 1 : 0 });
  }
  return midi.toArray();
}
