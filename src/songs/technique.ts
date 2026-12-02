import { sortNotes, type Hand, type Song, type SongNote } from './types';

/** Scales and arpeggios generated on demand as practice songs (id "tech:…"). */
export type TechType = 'major' | 'natural-minor' | 'harmonic-minor' | 'melodic-minor' | 'chromatic' | 'arp-major' | 'arp-minor';

export interface TechParams {
  type: TechType;
  root: number; // pitch class 0..11
  octaves: 1 | 2;
  sub: 1 | 2; // notes per beat: quarters or eighths
  bpm: number;
}

const STEPS: Record<TechType, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  'natural-minor': [0, 2, 3, 5, 7, 8, 10],
  'harmonic-minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic-minor': [0, 2, 3, 5, 7, 9, 11],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  'arp-major': [0, 4, 7],
  'arp-minor': [0, 3, 7],
};

const isMinor = (t: TechType) => t.includes('minor');

// Spelling of the key names by pitch class (major / minor keys).
const NAMES = {
  it: { major: ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'], minor: ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'] },
  en: { major: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], minor: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'] },
};

/** Key name: Do-Re-Mi or C-D-E spelling (independent of the UI language). */
export function keyName(root: number, type: TechType, naming: 'solfege' | 'letter') {
  return NAMES[naming === 'solfege' ? 'it' : 'en'][isMinor(type) ? 'minor' : 'major'][root];
}

const TYPE_NAME: Record<TechType, { it: string; en: string }> = {
  major: { it: 'Scala di %s maggiore', en: '%s major scale' },
  'natural-minor': { it: 'Scala di %s minore naturale', en: '%s natural minor scale' },
  'harmonic-minor': { it: 'Scala di %s minore armonica', en: '%s harmonic minor scale' },
  'melodic-minor': { it: 'Scala di %s minore melodica', en: '%s melodic minor scale' },
  chromatic: { it: 'Scala cromatica da %s', en: 'Chromatic scale from %s' },
  'arp-major': { it: 'Arpeggio di %s maggiore', en: '%s major arpeggio' },
  'arp-minor': { it: 'Arpeggio di %s minore', en: '%s minor arpeggio' },
};

export function techTitle(p: TechParams, lang: 'it' | 'en', naming: 'solfege' | 'letter' = lang === 'it' ? 'solfege' : 'letter') {
  const oct = lang === 'it' ? (p.octaves === 1 ? '1 ottava' : '2 ottave') : p.octaves === 1 ? '1 octave' : '2 octaves';
  return `${TYPE_NAME[p.type][lang].replace('%s', keyName(p.root, p.type, naming))} · ${oct}`;
}

export const techId = (p: TechParams) => `tech:${p.type}:${p.root}:${p.octaves}:${p.sub}:${p.bpm}`;

export function parseTechId(id: string): TechParams | null {
  const m = /^tech:([a-z-]+):(\d+):([12]):([12]):(\d+)$/.exec(id);
  if (!m || !(m[1] in STEPS)) return null;
  return { type: m[1] as TechType, root: Number(m[2]) % 12, octaves: Number(m[3]) as 1 | 2, sub: Number(m[4]) as 1 | 2, bpm: Math.max(30, Math.min(240, Number(m[5]))) };
}

/** Pitches going up `octaves` octaves and back down (melodic minor descends natural). */
export function techPitches(p: TechParams, start: number): number[] {
  const up: number[] = [];
  for (let o = 0; o < p.octaves; o++) for (const s of STEPS[p.type]) up.push(start + o * 12 + s);
  up.push(start + p.octaves * 12);
  const downSteps = p.type === 'melodic-minor' ? STEPS['natural-minor'] : STEPS[p.type];
  const down: number[] = [];
  for (let o = p.octaves - 1; o >= 0; o--) for (const s of [...downSteps].reverse()) down.push(start + o * 12 + s);
  return [...up, ...down];
}

export function buildTechSong(p: TechParams): Song {
  const spb = 60 / p.bpm;
  const step = spb / p.sub;
  // Right hand from the root above middle C (C4..B4), left hand an octave lower.
  const rhStart = 60 + p.root;
  const notes: SongNote[] = [];
  const pitches = techPitches(p, rhStart);
  const perBar = 4 * p.sub;
  const total = Math.ceil(pitches.length / perBar) * perBar;
  for (const [hand, shift] of [['R', 0], ['L', -12]] as [Hand, number][]) {
    pitches.forEach((pitch, i) => {
      const last = i === pitches.length - 1;
      const len = last ? (total - i) * step : step;
      notes.push({ pitch: pitch + shift, time: i * step, duration: len * 0.92, velocity: 80, hand, track: hand === 'R' ? 0 : 1 });
    });
  }
  const bars: number[] = [];
  for (let b = 0; b < total; b += perBar) bars.push(b * step);
  return {
    id: techId(p),
    title: `${techTitle(p, 'it')} / ${techTitle(p, 'en')}`,
    level: 2,
    source: 'builtin',
    notes: sortNotes(notes),
    pedal: [],
    bars,
    duration: total * step,
    bpm: p.bpm,
    timeSignature: [4, 4],
    tags: ['exercise', 'technique'],
  };
}
