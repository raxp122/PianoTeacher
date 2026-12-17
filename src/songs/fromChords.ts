import type { AudioAnalysis, ChordSeg } from '../audio/analyze';
import { pitchClassName, type NoteNaming } from '../core/notes';
import type { PedalEvent, Song, SongNote } from './types';

/** Chord symbol shown above the notes: "C", "Am" / "Do", "Lam"; flats in flat keys. */
export function chordName(c: Pick<ChordSeg, 'root' | 'quality'>, naming: NoteNaming, flats: boolean): string {
  if (c.quality === 'N') return '–';
  let name = pitchClassName(c.root, naming);
  if (flats && name.includes('♯')) name = pitchClassName(c.root + 1, naming).replace(/♯$/, '') + '♭';
  return name + (c.quality === 'min' ? 'm' : '');
}

/** Keys written with flats (F, B♭, E♭… and their relative minors). */
export function flatKey(key: { root: number; minor: boolean }): boolean {
  const major = key.minor ? (key.root + 3) % 12 : key.root;
  return [5, 10, 3, 8, 1].includes(major);
}

export interface ChordMark { time: number; root: number; quality: ChordSeg['quality'] }

/** Bar start times from the beats (a pickup bar at 0 if the first downbeat comes later). */
export function barTimes(a: AudioAnalysis): number[] {
  const bars: number[] = [];
  for (let i = a.downbeat; i < a.beats.length; i += a.beatsPerBar) bars.push(a.beats[i]);
  if (!bars.length || bars[0] > 0.05) bars.unshift(0);
  return bars;
}

const triad = (c: ChordMark) => [c.root, (c.root + (c.quality === 'min' ? 3 : 4)) % 12, (c.root + 7) % 12];

/** Close-position triad nearest to the previous one (little hand movement), around C4–E5. */
function voice(c: ChordMark, prev: number[] | null): number[] {
  const pcs = triad(c);
  const options: number[][] = [];
  for (let base = 55; base <= 67; base++) {
    if (!pcs.includes(base % 12)) continue;
    const v = [base];
    while (v.length < 3) {
      let p = v[v.length - 1] + 1;
      while (!pcs.includes(p % 12) || v.some((q) => q % 12 === p % 12)) p++;
      v.push(p);
    }
    if (v[2] <= 79) options.push(v);
  }
  const centre = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const target = prev ? centre(prev) : 64;
  options.sort((a, b) => Math.abs(centre(a) - target) - Math.abs(centre(b) - target));
  return options[0];
}

const bassOf = (root: number, lo = 41) => lo + ((root - lo) % 12 + 12) % 12;

/**
 * Two hands from the chords, by level:
 * 1 · right: chord held; left: root held
 * 2 · right: chord on beats 1 and 3; left: root held
 * 3 · right: chord on every beat; left: root + fifth on beats 1 and 3
 * 4 · right: chord on every beat; left: 1-5-8-5 on the beats, pedal
 * 5 · right: broken chord in eighths; left: root and octave on 1 and 3, fifth on 2 and 4, pedal
 */
export function songFromChords(a: AudioAnalysis, level: number, meta: { id: string; title: string }): Song & { chords: ChordMark[] } {
  const bars = barTimes(a);
  const beats = a.beats;
  const notes: SongNote[] = [];
  const pedal: PedalEvent[] = [];
  const add = (pitch: number, time: number, end: number, hand: 'L' | 'R', velocity = 72) => {
    const duration = Math.max(0.08, (end - time) * 0.92);
    notes.push({ pitch, time, duration, velocity, hand, track: hand === 'R' ? 0 : 1 });
  };
  // Beats inside [t0, t1): their indices.
  const beatsIn = (t0: number, t1: number) => {
    const out: number[] = [];
    for (let i = 0; i < beats.length; i++) if (beats[i] >= t0 - 0.03 && beats[i] < t1 - 0.03) out.push(i);
    return out;
  };
  const isStrong = (i: number) => {
    const k = ((i - a.downbeat) % a.beatsPerBar + a.beatsPerBar) % a.beatsPerBar;
    return k === 0 || (a.beatsPerBar === 4 && k === 2);
  };
  const beatEnd = (i: number, limit: number) => Math.min(limit, beats[i + 1] ?? limit);

  // Chord pieces cut at bar lines, so each bar restates its chord.
  const pieces: { t0: number; t1: number; c: ChordMark }[] = [];
  const edges = [...bars, a.duration];
  for (const c of a.chords) {
    if (c.quality === 'N') continue;
    let t = c.time;
    for (let b = 0; b < bars.length && t < c.end - 0.05; b++) {
      const bEnd = edges[b + 1];
      if (bEnd <= t + 0.05) continue;
      const end = Math.min(c.end, bEnd);
      if (end - t > 0.12) pieces.push({ t0: t, t1: end, c });
      t = end;
    }
  }

  let prevVoicing: number[] | null = null;
  for (const { t0, t1, c } of pieces) {
    const v = voice(c, prevVoicing);
    prevVoicing = v;
    const root = bassOf(c.root);
    const fifth = root + 7;
    const inner = beatsIn(t0, t1);
    // Right hand.
    if (level <= 1 || inner.length === 0) v.forEach((p) => add(p, t0, t1, 'R'));
    else if (level === 2) {
      const hits = inner.filter((i, k) => k === 0 || isStrong(i));
      hits.forEach((i, k) => { const s = k === 0 ? t0 : beats[i]; const e = k + 1 < hits.length ? beats[hits[k + 1]] : t1; v.forEach((p) => add(p, s, e, 'R')); });
    } else if (level <= 4) {
      inner.forEach((i, k) => { const s = k === 0 ? t0 : beats[i]; v.forEach((p) => add(p, s, beatEnd(i, t1), 'R', isStrong(i) ? 76 : 64)); });
    } else {
      const arp = [v[0], v[1], v[2], v[0] + 12, v[2], v[1]];
      let n = 0;
      inner.forEach((i, k) => {
        const s = k === 0 ? t0 : beats[i];
        const e = beatEnd(i, t1);
        const mid = (s + e) / 2;
        add(arp[n++ % arp.length], s, mid, 'R', 70);
        add(arp[n++ % arp.length], mid, e, 'R', 60);
      });
    }
    // Left hand.
    if (level <= 2 || inner.length === 0) add(root, t0, t1, 'L', 70);
    else if (level === 3) {
      const hits = inner.filter((i, k) => k === 0 || isStrong(i));
      hits.forEach((i, k) => { const s = k === 0 ? t0 : beats[i]; const e = k + 1 < hits.length ? beats[hits[k + 1]] : t1; add(root, s, e, 'L'); add(fifth, s, e, 'L', 64); });
    } else if (level === 4) {
      const pat = [root, fifth, root + 12, fifth];
      inner.forEach((i, k) => add(pat[k % 4], k === 0 ? t0 : beats[i], beatEnd(i, t1), 'L', k === 0 ? 74 : 62));
    } else {
      inner.forEach((i, k) => {
        const s = k === 0 ? t0 : beats[i];
        const e = beatEnd(i, t1);
        if (isStrong(i) || k === 0) { add(root, s, e, 'L', 74); add(root + 12, s, e, 'L', 64); } else add(fifth, s, e, 'L', 62);
      });
    }
    if (level >= 4) { pedal.push({ time: t0 + 0.02, down: true }); pedal.push({ time: Math.max(t0 + 0.05, t1 - 0.03), down: false }); }
  }

  notes.sort((x, y) => x.time - y.time || x.pitch - y.pitch);
  const chords: ChordMark[] = a.chords.map((c) => ({ time: c.time, root: c.root, quality: c.quality }));
  return {
    id: meta.id,
    title: meta.title,
    level: Math.min(5, level),
    source: 'import',
    notes,
    pedal,
    bars,
    duration: a.duration,
    bpm: a.bpm,
    timeSignature: [a.beatsPerBar, 4],
    chords,
  };
}
