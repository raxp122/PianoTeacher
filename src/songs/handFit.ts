import { barAt, type Hand, type Song, type SongNote } from './types';

/** Widest comfortable stretch of each hand, thumb to little finger, in semitones. */
export interface Reach { L: number; R: number }

export interface FitResult {
  song: Song;
  /** Notes moved to the other hand. */
  moved: number;
  /** Bars (0-based) with chords still too wide for the hand. */
  tooWide: number[];
}

const SAME = 0.03; // notes starting within 30 ms are one chord
const other = (h: Hand): Hand => (h === 'L' ? 'R' : 'L');
const span = (ps: number[]) => (ps.length ? Math.max(...ps) - Math.min(...ps) : 0);

/**
 * Make each hand's part fit the player's hand. Many MIDI files put melody and
 * accompaniment in one "right hand" track, giving chords no hand can reach.
 * Where a hand would have to stretch (counting notes it is still holding)
 * beyond its reach, the fewest notes on the side of the other hand move to it,
 * if the other hand is free enough at that moment (notes it already holds may
 * be released). Notes still held count only when the pedal is up. What still
 * doesn't fit is reported.
 */
export function fitHands(song: Song, reach: Reach): FitResult {
  const notes: SongNote[] = song.notes.map((n) => ({ ...n }));
  let moved = 0;
  const tooWide = new Set<number>();
  const pedalDown = (t: number) => {
    let down = false;
    for (const p of song.pedal) { if (p.time > t + SAME) break; down = p.down; }
    return down;
  };
  const onsets = [...new Set(notes.map((n) => Math.round(n.time / SAME)))].sort((a, b) => a - b);

  for (const key of onsets) {
    for (const h of ['R', 'L'] as Hand[]) {
      const group = notes.filter((n) => n.hand === h && Math.round(n.time / SAME) === key);
      if (!group.length) continue;
      const t = group[0].time;
      // Notes still held count only without the pedal: with it down they can be let go.
      const held = pedalDown(t) ? [] : notes.filter((n) => n.hand === h && n.time < t - SAME && n.time + n.duration > t + 0.05);
      if (span([...group, ...held].map((n) => n.pitch)) <= reach[h]) continue;
      // Notes nearest to the other hand go first.
      const order = [...group].sort((a, b) => (h === 'R' ? a.pitch - b.pitch : b.pitch - a.pitch));
      const o = other(h);
      let done = false;
      for (let k = 1; k <= order.length && !done; k++) {
        const give = order.slice(0, k);
        const keep = [...order.slice(k), ...held];
        if (span(keep.map((n) => n.pitch)) > reach[h]) continue;
        const end = Math.max(...give.map((n) => n.time + n.duration));
        // What the other hand plays while these notes sound (held-over notes can be let go).
        const busy = notes.filter((n) => n.hand === o && n.time >= t - SAME && n.time < end - 0.05);
        const theirs = [...busy, ...give].map((n) => n.pitch);
        if (span(theirs) > reach[o]) continue;
        // Don't cross the hands: the left hand stays below the right.
        const mine = keep.map((n) => n.pitch);
        if (mine.length && (h === 'R' ? Math.max(...theirs) > Math.min(...mine) : Math.min(...theirs) < Math.max(...mine))) continue;
        for (const n of give) { n.hand = o; n.finger = undefined; }
        moved += give.length;
        done = true;
      }
      if (!done) tooWide.add(barAt(song, t));
    }
  }
  return { song: moved ? { ...song, notes } : song, moved, tooWide: [...tooWide].sort((a, b) => a - b) };
}

/** Musical name of a stretch, for the settings page. */
export function reachName(semitones: number, lang: 'it' | 'en'): string {
  const it = ['', '', '', '', '', '', '', '', 'sesta minore', 'sesta', 'settima minore', 'settima', 'ottava', 'nona minore', 'nona', 'decima minore', 'decima', 'undicesima', 'undicesima eccedente', 'dodicesima'];
  const en = ['', '', '', '', '', '', '', '', 'minor 6th', '6th', 'minor 7th', '7th', 'octave', 'minor 9th', '9th', 'minor 10th', '10th', '11th', 'augmented 11th', '12th'];
  return (lang === 'it' ? it : en)[semitones] ?? `${semitones}`;
}
