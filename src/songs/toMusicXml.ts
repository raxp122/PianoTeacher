import { estimateKey } from './key';
import type { Hand, Song, SongNote } from './types';

/** Divisions per quarter note: a sixteenth-note grid. */
const DIV = 4;

const SHARP_NAMES: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const FLAT_NAMES: [string, number][] = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];

/** Key signature (circle-of-fifths position, -6..6) for a tonic pitch class. */
export function keyFifths(root: number, minor: boolean): number {
  const major = minor ? (root + 3) % 12 : root;
  // Fifths of each major key, preferring the version with fewer accidentals (F# over Gb).
  const FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
  return FIFTHS[major];
}

export function spell(pitch: number, fifths: number): { step: string; alter: number; octave: number } {
  const pc = ((pitch % 12) + 12) % 12;
  const [step, alter] = (fifths < 0 ? FLAT_NAMES : SHARP_NAMES)[pc];
  const octave = Math.floor(pitch / 12) - 1;
  return { step, alter, octave };
}

/** Note types that fit a duration in divisions, longest first. Dotted values included. */
const VALUES: [number, string, boolean][] = [
  [16, 'whole', false], [12, 'half', true], [8, 'half', false], [6, 'quarter', true],
  [4, 'quarter', false], [3, 'eighth', true], [2, 'eighth', false], [1, '16th', false],
];

/** Split a length into notatable pieces, longest first. */
export function splitLength(len: number): [number, string, boolean][] {
  const out: [number, string, boolean][] = [];
  let left = len;
  while (left > 0) {
    const v = VALUES.find(([d]) => d <= left)!;
    out.push(v);
    left -= v[0];
  }
  return out;
}

/** Split [a, b) so that anything starting off the beat first runs only to the next beat (readable rhythm). */
export function splitSpan(a: number, b: number, beat: number): [number, string, boolean][] {
  const out: [number, string, boolean][] = [];
  let p = a;
  while (p < b) {
    const off = p % beat;
    const to = off ? Math.min(b, p - off + beat) : b;
    const [first] = splitLength(to - p);
    out.push(first);
    p += first[0];
  }
  return out;
}

interface Event { start: number; len: number; pitches: number[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Quantize a time (s) to a position in divisions from the start of the piece. */
function makeQuantizer(song: Song, barDivs: number) {
  const bars = song.bars.length ? song.bars : [0];
  const lastLen = bars.length > 1 ? bars[bars.length - 1] - bars[bars.length - 2] : (60 / song.bpm) * barDivs / DIV;
  return (t: number) => {
    let i = 0;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m] <= t + 1e-6) lo = m; else hi = m - 1; }
    i = lo;
    const start = bars[i];
    const len = i + 1 < bars.length ? bars[i + 1] - start : lastLen;
    const frac = len > 0 ? (t - start) / len : 0;
    return i * barDivs + Math.round(frac * barDivs);
  };
}

/** One monophonic-rhythm stream of chords for a hand: same onset = chord, overlaps are trimmed. */
function eventsFor(notes: SongNote[], q: (t: number) => number): Event[] {
  const byStart = new Map<number, { end: number; pitches: number[] }>();
  for (const n of notes) {
    const s = q(n.time);
    let e = q(n.time + n.duration);
    if (e <= s) e = s + 1;
    const g = byStart.get(s);
    if (g) { g.end = Math.max(g.end, e); if (!g.pitches.includes(n.pitch)) g.pitches.push(n.pitch); }
    else byStart.set(s, { end: e, pitches: [n.pitch] });
  }
  const starts = [...byStart.keys()].sort((a, b) => a - b);
  return starts.map((s, k) => {
    const g = byStart.get(s)!;
    const next = k + 1 < starts.length ? starts[k + 1] : Infinity;
    return { start: s, len: Math.min(g.end, next) - s, pitches: g.pitches.sort((a, b) => a - b) };
  });
}

/**
 * Engrave-ready MusicXML (score-partwise 4.0) from a Song: one piano part, two staves
 * (right hand treble, left hand bass), a sixteenth-note grid, rests, ties across bars and
 * a key signature estimated from the notes.
 */
export function songToMusicXml(song: Song): string {
  const [num, den] = song.timeSignature;
  const barDivs = Math.max(1, Math.round(num * (4 / den) * DIV));
  const beat = Math.max(1, Math.round((4 / den) * DIV));
  const q = makeQuantizer(song, barDivs);
  const { root, minor } = estimateKey(song);
  const fifths = keyFifths(root, minor);

  const hands: Hand[] = ['R', 'L'];
  const streams = hands.map((h) => eventsFor(song.notes.filter((n) => n.hand === h), q));
  const end = Math.max(barDivs, ...streams.flatMap((s) => s.map((e) => e.start + e.len)));
  const barCount = Math.max(1, Math.ceil(end / barDivs));

  // Per hand: per bar, a list of pieces (notes/rests) that exactly fill the bar.
  type Piece = { len: number; type: string; dot: boolean; pitches: number[]; tieStart: boolean; tieStop: boolean };
  const perHand = streams.map((events) => {
    const bars: Piece[][] = Array.from({ length: barCount }, () => []);
    const fill = (from: number, to: number, pitches: number[]) => {
      // Break at bar lines, then into notatable values; tie the note pieces together.
      const chunks: [number, number][] = [];
      for (let p = from; p < to;) {
        const barEnd = (Math.floor(p / barDivs) + 1) * barDivs;
        const e = Math.min(to, barEnd);
        chunks.push([p, e]);
        p = e;
      }
      const all: { bar: number; piece: Piece }[] = [];
      for (const [a, b] of chunks) {
        const bar = Math.floor(a / barDivs);
        for (const [len, type, dot] of splitSpan(a - bar * barDivs, b - bar * barDivs, beat)) all.push({ bar, piece: { len, type, dot, pitches, tieStart: false, tieStop: false } });
      }
      if (pitches.length) all.forEach((x, k) => { x.piece.tieStop = k > 0; x.piece.tieStart = k < all.length - 1; });
      for (const x of all) bars[x.bar].push(x.piece);
    };
    let pos = 0;
    for (const ev of events) {
      if (ev.start > pos) fill(pos, ev.start, []);
      fill(Math.max(ev.start, pos), ev.start + ev.len, ev.pitches);
      pos = ev.start + ev.len;
    }
    if (pos < barCount * barDivs) fill(pos, barCount * barDivs, []);
    return bars;
  });

  const noteXml = (p: Piece, staff: number, pitch: number | null, chord: boolean) => {
    const parts = ['<note>'];
    if (chord) parts.push('<chord/>');
    if (pitch === null) parts.push(p.len === barDivs ? '<rest measure="yes"/>' : '<rest/>');
    else {
      const s = spell(pitch, fifths);
      parts.push(`<pitch><step>${s.step}</step>${s.alter ? `<alter>${s.alter}</alter>` : ''}<octave>${s.octave}</octave></pitch>`);
    }
    parts.push(`<duration>${p.len}</duration>`);
    if (pitch !== null && p.tieStop) parts.push('<tie type="stop"/>');
    if (pitch !== null && p.tieStart) parts.push('<tie type="start"/>');
    parts.push(`<voice>${staff}</voice>`);
    if (!(pitch === null && p.len === barDivs)) parts.push(`<type>${p.type}</type>`);
    if (p.dot) parts.push('<dot/>');
    parts.push(`<staff>${staff}</staff>`);
    if (pitch !== null && (p.tieStart || p.tieStop)) {
      parts.push(`<notations>${p.tieStop ? '<tied type="stop"/>' : ''}${p.tieStart ? '<tied type="start"/>' : ''}</notations>`);
    }
    parts.push('</note>');
    return parts.join('');
  };

  const measures: string[] = [];
  for (let b = 0; b < barCount; b++) {
    const m: string[] = [`<measure number="${b + 1}">`];
    if (b === 0) {
      m.push(`<attributes><divisions>${DIV}</divisions><key><fifths>${fifths}</fifths><mode>${minor ? 'minor' : 'major'}</mode></key>`
        + `<time><beats>${num}</beats><beat-type>${den}</beat-type></time><staves>2</staves>`
        + '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>');
      m.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(song.bpm)}</per-minute></metronome></direction-type><sound tempo="${Math.round(song.bpm)}"/></direction>`);
    }
    perHand.forEach((bars, h) => {
      const staff = h + 1;
      if (h === 1) m.push(`<backup><duration>${barDivs}</duration></backup>`);
      for (const p of bars[b]) {
        if (!p.pitches.length) m.push(noteXml(p, staff, null, false));
        else p.pitches.forEach((pitch, k) => m.push(noteXml(p, staff, pitch, k > 0)));
      }
    });
    if (b === barCount - 1) m.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');
    m.push('</measure>');
    measures.push(m.join(''));
  }

  return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    + '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n'
    + '<score-partwise version="4.0">'
    + `<work><work-title>${esc(song.title)}</work-title></work>`
    + (song.composer ? `<identification><creator type="composer">${esc(song.composer)}</creator></identification>` : '')
    + '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>'
    + `<part id="P1">${measures.join('\n')}</part></score-partwise>\n`;
}
