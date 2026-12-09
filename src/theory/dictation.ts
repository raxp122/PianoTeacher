/** Melodic dictation: short melodies to hear and play back. Pure and testable. */

export interface DictLevel {
  /** Notes in the melody. */
  len: number;
  /** Largest move between two notes, in scale steps. */
  maxStep: number;
  /** Lowest / highest scale degree (0 = tonic, 7 = tonic an octave up). */
  lo: number;
  hi: number;
  /** Possible keys: tonic pitch class + minor. */
  keys: { pc: number; minor: boolean }[];
  /** Degrees the melody can start on. */
  starts: number[];
}

const C = [{ pc: 0, minor: false }];
const EASY_MAJOR = [0, 7, 5].map((pc) => ({ pc, minor: false })); // C G F
const MAJOR = [0, 7, 2, 9, 5, 10, 3].map((pc) => ({ pc, minor: false })); // up to 3 sharps/flats
const MINOR = [9, 4, 2].map((pc) => ({ pc, minor: true })); // A E D minor

export const DICT_LEVELS: DictLevel[] = [
  { len: 1, maxStep: 7, lo: 0, hi: 7, keys: C, starts: [0, 1, 2, 3, 4, 5, 6, 7] },
  { len: 3, maxStep: 1, lo: 0, hi: 4, keys: C, starts: [0] },
  { len: 4, maxStep: 2, lo: 0, hi: 7, keys: C, starts: [0, 2, 4] },
  { len: 5, maxStep: 4, lo: -3, hi: 7, keys: EASY_MAJOR, starts: [0, 2, 4] },
  { len: 6, maxStep: 4, lo: -3, hi: 9, keys: [...MAJOR, ...MINOR], starts: [0, 2, 4] },
];

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];

/** Pitch of a scale degree (may be negative or above 7) from a tonic MIDI pitch. */
export function degreePitch(tonic: number, degree: number, minor: boolean): number {
  const sc = minor ? HARMONIC_MINOR : MAJOR_SCALE;
  const oct = Math.floor(degree / 7);
  return tonic + 12 * oct + sc[((degree % 7) + 7) % 7];
}

export interface Dictation {
  level: number;
  /** Tonic MIDI pitch (around middle C). */
  tonic: number;
  minor: boolean;
  /** The melody's pitches. */
  pitches: number[];
}

/** Tonic placed so the melody stays around C4..C5. */
function tonicFor(pc: number): number {
  return 60 + (pc > 6 ? pc - 12 : pc);
}

export function makeDictation(level: number, rnd: () => number = Math.random): Dictation {
  const L = DICT_LEVELS[Math.max(0, Math.min(DICT_LEVELS.length - 1, level - 1))];
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length) % a.length];
  const key = pick(L.keys);
  const tonic = tonicFor(key.pc);
  let degs: number[] = [];
  // Longer melodies end on the tonic (or the octave): retry until the last move can get there.
  for (let attempt = 0; attempt < 40; attempt++) {
    degs = walk(L, pick);
    if (L.len < 4) break;
    const prev = degs[L.len - 2];
    const home = [0, 7].filter((d) => d !== prev && Math.abs(d - prev) <= L.maxStep && d >= L.lo && d <= L.hi);
    if (home.length) { degs[L.len - 1] = home.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))[0]; break; }
  }
  return { level, tonic, minor: key.minor, pitches: degs.map((d) => degreePitch(tonic, d, key.minor)) };
}

function walk(L: DictLevel, pick: <T>(a: T[]) => T): number[] {
  const degs: number[] = [pick(L.starts)];
  while (degs.length < L.len) {
    const prev = degs[degs.length - 1];
    const options: number[] = [];
    for (let s = -L.maxStep; s <= L.maxStep; s++) {
      const d = prev + s;
      if (s === 0 || d < L.lo || d > L.hi) continue;
      // Small steps are more common than leaps (singable melodies).
      const w = Math.abs(s) === 1 ? 4 : Math.abs(s) === 2 ? 2 : 1;
      for (let i = 0; i < w; i++) options.push(d);
    }
    degs.push(pick(options));
  }
  return degs;
}

/** Tonic triad used as the reference before each melody. */
export function tonicChord(d: Pick<Dictation, 'tonic' | 'minor'>): number[] {
  return [d.tonic, d.tonic + (d.minor ? 3 : 4), d.tonic + 7];
}

/** Whether a played note matches the melody note (any octave unless exact). */
export function sameNote(played: number, target: number, exactOctave: boolean): boolean {
  return exactOctave ? played === target : (played - target) % 12 === 0;
}

/** Score of one melody: first try 1, second 0.6, third 0.3, revealed 0. */
export function dictationScore(tries: number, revealed: boolean): number {
  if (revealed) return 0;
  return [1, 0.6, 0.3][tries - 1] ?? 0;
}
