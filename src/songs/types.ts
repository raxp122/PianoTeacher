export type Hand = 'L' | 'R';

export interface SongNote {
  pitch: number;
  /** Start in seconds at 100% speed. */
  time: number;
  duration: number;
  velocity: number;
  hand: Hand;
  /** Index of the source track (for imported MIDI). */
  track: number;
  /** Optional finger number 1-5. */
  finger?: number;
}

export interface PedalEvent {
  time: number;
  down: boolean;
}

export interface Song {
  id: string;
  title: string;
  composer?: string;
  /** 1 (very easy) … 5 (hard). */
  level: number;
  source: 'builtin' | 'import';
  /** Notes sorted by time then pitch. */
  notes: SongNote[];
  pedal: PedalEvent[];
  /** Start time (s) of every bar; used for A-B loops and error maps. */
  bars: number[];
  duration: number;
  bpm: number;
  timeSignature: [number, number];
  tags?: string[];
  /** Made from a recording: the recording plays along and its chords are shown. */
  audio?: boolean;
  /** A recording linked to a score: where each score beat falls in it (see audio/align). */
  backing?: { offset: number; rate: number; beats?: number[]; period?: number; v?: number };
  chords?: { time: number; root: number; quality: 'maj' | 'min' | 'N'; bass?: number }[];
  key?: { root: number; minor: boolean };
}

export function sortNotes(notes: SongNote[]) {
  return notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
}

export function songRange(song: Song): [number, number] {
  let lo = 127;
  let hi = 0;
  for (const n of song.notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  if (lo > hi) return [48, 84];
  // Show at least ~2 octaves and a little margin.
  lo -= 2;
  hi += 2;
  while (hi - lo < 36) { lo--; hi++; }
  return [Math.max(21, lo), Math.min(108, hi)];
}

export function barAt(song: Song, time: number): number {
  const b = song.bars;
  let lo = 0;
  let hi = b.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (b[mid] <= time + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Built-in titles are "Italian / English"; show the one for the UI language. */
export function displayTitle(title: string, lang: 'it' | 'en') {
  const p = title.split(' / ');
  return p.length === 2 ? (lang === 'it' ? p[0] : p[1]) : title;
}
