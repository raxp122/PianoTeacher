import { pitchClassName, type NoteNaming } from './notes';

interface Template {
  intervals: number[];
  symbol: string;
  it: string;
  en: string;
}

// Ordered by preference: simpler chords first.
const TEMPLATES: Template[] = [
  { intervals: [0, 4, 7], symbol: '', it: 'maggiore', en: 'major' },
  { intervals: [0, 3, 7], symbol: 'm', it: 'minore', en: 'minor' },
  { intervals: [0, 3, 6], symbol: 'dim', it: 'diminuito', en: 'diminished' },
  { intervals: [0, 4, 8], symbol: 'aug', it: 'aumentato', en: 'augmented' },
  { intervals: [0, 2, 7], symbol: 'sus2', it: 'sus2', en: 'sus2' },
  { intervals: [0, 5, 7], symbol: 'sus4', it: 'sus4', en: 'sus4' },
  { intervals: [0, 4, 7, 10], symbol: '7', it: 'settima di dominante', en: 'dominant 7th' },
  { intervals: [0, 4, 7, 11], symbol: 'maj7', it: 'settima maggiore', en: 'major 7th' },
  { intervals: [0, 3, 7, 10], symbol: 'm7', it: 'minore settima', en: 'minor 7th' },
  { intervals: [0, 3, 6, 10], symbol: 'm7♭5', it: 'semidiminuito', en: 'half-diminished' },
  { intervals: [0, 3, 6, 9], symbol: 'dim7', it: 'settima diminuita', en: 'diminished 7th' },
  { intervals: [0, 3, 7, 11], symbol: 'm(maj7)', it: 'minore settima maggiore', en: 'minor-major 7th' },
  { intervals: [0, 4, 7, 9], symbol: '6', it: 'sesta', en: 'sixth' },
  { intervals: [0, 3, 7, 9], symbol: 'm6', it: 'minore sesta', en: 'minor sixth' },
  { intervals: [0, 2, 4, 7], symbol: 'add9', it: 'add9', en: 'add9' },
  { intervals: [0, 2, 4, 7, 10], symbol: '9', it: 'nona', en: 'ninth' },
  { intervals: [0, 2, 4, 7, 11], symbol: 'maj9', it: 'nona maggiore', en: 'major 9th' },
  { intervals: [0, 2, 3, 7, 10], symbol: 'm9', it: 'minore nona', en: 'minor 9th' },
  // Power chord / "fifth" (two notes)
  { intervals: [0, 7], symbol: '5', it: 'quinta vuota', en: 'power chord' },
];

export interface ChordMatch {
  root: number; // pitch class
  bass: number; // pitch class
  template: Template;
  /** 0 = root position, 1 = first inversion... -1 = slash chord with non-chord bass. */
  inversion: number;
}

export function detectChord(pitches: number[]): ChordMatch | null {
  if (pitches.length < 2) return null;
  const sorted = [...pitches].sort((a, b) => a - b);
  const bass = sorted[0] % 12;
  const pcs = [...new Set(sorted.map((p) => p % 12))];
  if (pcs.length < 2) return null;
  let best: ChordMatch | null = null;
  let bestScore = -Infinity;
  for (const root of pcs) {
    const rel = new Set(pcs.map((pc) => (pc - root + 12) % 12));
    TEMPLATES.forEach((t, ti) => {
      if (t.intervals.length !== rel.size) return;
      if (!t.intervals.every((i) => rel.has(i))) return;
      // Prefer root in bass, then simpler templates.
      const score = (root === bass ? 100 : 0) - ti;
      if (score > bestScore) {
        bestScore = score;
        const bassInterval = (bass - root + 12) % 12;
        const idx = t.intervals.indexOf(bassInterval);
        best = { root, bass, template: t, inversion: idx };
      }
    });
  }
  return best;
}

export function chordLabel(m: ChordMatch, naming: NoteNaming): string {
  const root = pitchClassName(m.root, naming);
  const base = root + m.template.symbol;
  return m.inversion > 0 ? `${base}/${pitchClassName(m.bass, naming)}` : base;
}

export function chordDescription(m: ChordMatch, naming: NoteNaming, lang: 'it' | 'en'): string {
  const root = pitchClassName(m.root, naming);
  const q = m.template[lang];
  const inv =
    m.inversion <= 0
      ? lang === 'it' ? 'stato fondamentale' : 'root position'
      : lang === 'it' ? `${m.inversion}° rivolto` : ['', '1st', '2nd', '3rd', '4th'][m.inversion] + ' inversion';
  return `${root} ${q} · ${inv}`;
}

const INTERVALS_IT = ['unisono', '2ª minore', '2ª maggiore', '3ª minore', '3ª maggiore', '4ª giusta', 'tritono', '5ª giusta', '6ª minore', '6ª maggiore', '7ª minore', '7ª maggiore', 'ottava'];
const INTERVALS_EN = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th', 'octave'];

export function intervalName(semitones: number, lang: 'it' | 'en'): string {
  const s = Math.abs(semitones);
  const names = lang === 'it' ? INTERVALS_IT : INTERVALS_EN;
  if (s <= 12) return names[s];
  const octaves = Math.floor(s / 12);
  const rest = s % 12;
  return `${names[rest]} + ${octaves} ${lang === 'it' ? (octaves > 1 ? 'ottave' : 'ottava') : octaves > 1 ? 'octaves' : 'octave'}`;
}
