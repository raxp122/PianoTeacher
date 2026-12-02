import { diatonic, fromDiatonic, LETTERS, noteToPitch, type Accidental, type WrittenNote } from './reading';

/** Intervals: diatonic steps + semitones give a correctly spelled second note. */
export interface IntervalDef { id: string; steps: number; semis: number; basic: boolean }
export const INTERVALS: IntervalDef[] = [
  { id: 'm2', steps: 1, semis: 1, basic: false },
  { id: 'M2', steps: 1, semis: 2, basic: true },
  { id: 'm3', steps: 2, semis: 3, basic: true },
  { id: 'M3', steps: 2, semis: 4, basic: true },
  { id: 'P4', steps: 3, semis: 5, basic: true },
  { id: 'A4', steps: 3, semis: 6, basic: false },
  { id: 'P5', steps: 4, semis: 7, basic: true },
  { id: 'm6', steps: 5, semis: 8, basic: false },
  { id: 'M6', steps: 5, semis: 9, basic: false },
  { id: 'm7', steps: 6, semis: 10, basic: false },
  { id: 'M7', steps: 6, semis: 11, basic: false },
  { id: 'P8', steps: 7, semis: 12, basic: true },
];

/** Chord qualities as stacked thirds (semitones above the root for 3rd and 5th). */
export interface ChordDef { id: string; third: number; fifth: number; basic: boolean }
export const CHORDS: ChordDef[] = [
  { id: 'maj', third: 4, fifth: 7, basic: true },
  { id: 'min', third: 3, fifth: 7, basic: true },
  { id: 'dim', third: 3, fifth: 6, basic: false },
  { id: 'aug', third: 4, fifth: 8, basic: false },
];

/** Note `steps` letters above `n`, with the accidental that makes `semis` semitones. Null if it needs ## or bb. */
export function noteAbove(n: WrittenNote, steps: number, semis: number): WrittenNote | null {
  const target = noteToPitch(n) + semis;
  const base = fromDiatonic(diatonic(n) + steps);
  const diff = target - noteToPitch(base);
  const acc: Accidental | null = diff === 0 ? '' : diff === 1 ? '#' : diff === -1 ? 'b' : null;
  return acc === null ? null : { ...base, acc };
}

export interface IntervalQ { kind: 'interval'; def: IntervalDef; low: WrittenNote; high: WrittenNote }
export interface ChordQ {
  kind: 'chord';
  def: ChordDef;
  root: WrittenNote;
  /** 0 = root position, 1 = first inversion, 2 = second inversion. */
  inversion: number;
  /** Written notes from bottom to top. */
  notes: WrittenNote[];
}
export type Question = IntervalQ | ChordQ;

const ROOT_ACC: Accidental[] = ['', '', '', '#', 'b'];

function randomRoot(rnd: () => number, lowOct: number, accidentals: boolean): WrittenNote {
  const letter = LETTERS[Math.floor(rnd() * 7)];
  const acc = accidentals ? ROOT_ACC[Math.floor(rnd() * ROOT_ACC.length)] : '';
  // Skip E#, B#, Cb, Fb as starting notes.
  const bad = (acc === '#' && (letter === 'E' || letter === 'B')) || (acc === 'b' && (letter === 'C' || letter === 'F'));
  return { letter, acc: bad ? '' : acc, octave: lowOct };
}

export function makeInterval(def: IntervalDef, rnd: () => number, accidentals = true): IntervalQ {
  for (let tries = 0; tries < 50; tries++) {
    const low = randomRoot(rnd, rnd() < 0.5 ? 4 : 3, accidentals);
    const high = noteAbove(low, def.steps, def.semis);
    if (high && noteToPitch(high) <= 84) return { kind: 'interval', def, low, high };
  }
  const low: WrittenNote = { letter: 'C', acc: '', octave: 4 };
  return { kind: 'interval', def, low, high: noteAbove(low, def.steps, def.semis)! };
}

export function makeChord(def: ChordDef, inversion: number, rnd: () => number, accidentals = true): ChordQ {
  for (let tries = 0; tries < 50; tries++) {
    const root = randomRoot(rnd, rnd() < 0.5 ? 4 : 3, accidentals);
    const third = noteAbove(root, 2, def.third);
    const fifth = noteAbove(root, 4, def.fifth);
    if (!third || !fifth) continue;
    const up = (n: WrittenNote): WrittenNote => ({ ...n, octave: n.octave + 1 });
    const notes = inversion === 0 ? [root, third, fifth] : inversion === 1 ? [third, fifth, up(root)] : [fifth, up(root), up(third)];
    if (noteToPitch(notes[2]) > 84) continue;
    return { kind: 'chord', def, root, inversion, notes };
  }
  return makeChord(CHORDS[0], 0, () => 0.1, false);
}

export function questionPitches(q: Question): number[] {
  return q.kind === 'interval' ? [noteToPitch(q.low), noteToPitch(q.high)] : q.notes.map(noteToPitch);
}

/** Card id used for spaced repetition (what is being learnt, not the exact notes). */
export function cardId(q: Question): string {
  return q.kind === 'interval' ? `int:${q.def.id}` : `chord:${q.def.id}:${q.inversion}`;
}

/** Does the set of held pitches play this chord (right notes, right bass)? */
export function playsChord(q: ChordQ, held: number[]): boolean {
  if (held.length < 3) return false;
  const want = new Set(q.notes.map((n) => ((noteToPitch(n) % 12) + 12) % 12));
  const got = new Set(held.map((p) => p % 12));
  if (got.size !== want.size || [...want].some((pc) => !got.has(pc))) return false;
  const bass = Math.min(...held) % 12;
  return bass === ((noteToPitch(q.notes[0]) % 12) + 12) % 12;
}
