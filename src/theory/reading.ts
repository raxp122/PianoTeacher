/**
 * Note-reading trainer: cards are (clef, written note) pairs, scheduled with
 * a Leitner-style spaced repetition so weak notes come back more often.
 */
export type Clef = 'treble' | 'bass';
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Accidental = '' | '#' | 'b';

export interface WrittenNote {
  letter: Letter;
  acc: Accidental;
  octave: number;
}

export interface Card {
  id: string; // e.g. "treble:F#4"
  clef: Clef;
  note: WrittenNote;
}

export interface CardStat {
  box: number; // 1 (new / weak) … 5 (known)
  seen: number;
  correct: number;
  totalMs: number;
  last: number; // timestamp
}

export const LETTERS: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMI: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToPitch(n: WrittenNote): number {
  return (n.octave + 1) * 12 + SEMI[n.letter] + (n.acc === '#' ? 1 : n.acc === 'b' ? -1 : 0);
}

/** Diatonic step number (C0 = 0, D0 = 1 … ) used for the staff position. */
export function diatonic(n: WrittenNote): number {
  return n.octave * 7 + LETTERS.indexOf(n.letter);
}

/** Diatonic step of the bottom staff line. */
export const BOTTOM_LINE: Record<Clef, number> = {
  treble: diatonic({ letter: 'E', acc: '', octave: 4 }),
  bass: diatonic({ letter: 'G', acc: '', octave: 2 }),
};

export function fromDiatonic(d: number, acc: Accidental = ''): WrittenNote {
  return { letter: LETTERS[((d % 7) + 7) % 7], acc, octave: Math.floor(d / 7) };
}

export function noteLabel(n: WrittenNote) {
  return `${n.letter}${n.acc}${n.octave}`;
}

export interface ReadingOptions {
  clefs: Clef[];
  /** Ledger lines allowed above/below the staff (0 = only on the staff). */
  ledger: number;
  accidentals: boolean;
}

/** All cards for the given options. */
export function buildDeck(o: ReadingOptions): Card[] {
  const cards: Card[] = [];
  for (const clef of o.clefs) {
    const bottom = BOTTOM_LINE[clef];
    // Staff spans bottom..bottom+8 (lines and spaces); each ledger line adds 2 steps.
    const lo = bottom - 1 - o.ledger * 2;
    const hi = bottom + 9 + o.ledger * 2;
    for (let d = lo; d <= hi; d++) {
      const accs: Accidental[] = o.accidentals ? ['', '#', 'b'] : [''];
      for (const acc of accs) {
        const note = fromDiatonic(d, acc);
        // Skip enharmonic oddities beginners never read (E#, B#, Cb, Fb).
        if ((acc === '#' && (note.letter === 'E' || note.letter === 'B')) || (acc === 'b' && (note.letter === 'C' || note.letter === 'F'))) continue;
        cards.push({ id: `${clef}:${noteLabel(note)}`, clef, note });
      }
    }
  }
  return cards;
}

/** Days-ish intervals translated to "cards in between" inside a session. */
const BOX_WEIGHT = [0, 8, 4, 2, 1, 0.5];

/**
 * Pick the next card: weak boxes are much more likely; never the same card
 * twice in a row; unseen cards are introduced gradually.
 */
export function pickCard(deck: Card[], stats: Record<string, CardStat>, lastId: string | null, rnd = Math.random): Card {
  const seenCount = deck.filter((c) => stats[c.id]).length;
  const weights = deck.map((c) => {
    if (c.id === lastId) return 0;
    const s = stats[c.id];
    if (!s) return seenCount < 6 ? 6 : 2; // introduce new notes a few at a time
    return BOX_WEIGHT[Math.max(1, Math.min(5, s.box))];
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < deck.length; i++) {
    r -= weights[i];
    if (r <= 0 && weights[i] > 0) return deck[i];
  }
  return deck.find((c) => c.id !== lastId) ?? deck[0];
}

/** Update a card after an answer. Fast correct answers climb faster. */
export function grade(prev: CardStat | undefined, correct: boolean, ms: number, now = Date.now()): CardStat {
  const s: CardStat = prev ? { ...prev } : { box: 1, seen: 0, correct: 0, totalMs: 0, last: 0 };
  s.seen++;
  s.last = now;
  if (correct) {
    s.correct++;
    s.totalMs += ms;
    s.box = Math.min(5, s.box + (ms < 2500 ? 1 : ms < 6000 ? 0.5 : 0));
  } else {
    s.box = 1;
  }
  return s;
}

/** Does a played pitch answer the card? */
export function isAnswer(card: Card, pitch: number, anyOctave: boolean): boolean {
  const target = noteToPitch(card.note);
  return anyOctave ? ((pitch - target) % 12 + 12) % 12 === 0 : pitch === target;
}

const SOLFEGE_LETTER: Record<Letter, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

/** Name as written (D♭ stays D♭), optionally with the octave. */
export function writtenLabel(n: WrittenNote, naming: 'solfege' | 'letter', withOctave = true): string {
  const name = (naming === 'solfege' ? SOLFEGE_LETTER[n.letter] : n.letter) + (n.acc === '#' ? '♯' : n.acc === 'b' ? '♭' : '');
  return withOctave ? name + n.octave : name;
}
