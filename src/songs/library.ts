import { buildSong, type SongSpec } from './notation';
import type { Song } from './types';

/** Built-in library: public-domain pieces and exercises. */
export const SPECS: SongSpec[] = [
  {
    id: 'ex-five-finger-c',
    title: 'Cinque dita in Do / Five-finger C',
    composer: 'Esercizio',
    level: 1,
    bpm: 80,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/q D4@2 E4@3 F4@4 | G4@5 F4@4 E4@3 D4@2 | C4@1/w'],
    L: ['C3@5/q D3@4 E3@3 F3@2 | G3@1 F3@2 E3@3 D3@4 | C3@5/w'],
  },
  {
    id: 'ex-hands-turns',
    title: 'Mani a turno / Taking turns',
    composer: 'Esercizio',
    level: 1,
    bpm: 70,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/h D4@2 | E4@3/w | r/w | r/w | E4@3/h D4@2 | C4@1/w | r/w | r/w | C4@1/q D4@2 E4@3 D4@2 | C4@1/w | r/w | r/w'],
    L: ['r/w | r/w | C3@5/h D3@4 | E3@3/w | r/w | r/w | E3@3/h D3@4 | C3@5/w | r/w | r/w | C3@5/q D3@4 E3@3 D3@4 | C3@5/w'],
  },
  {
    id: 'ex-mirror',
    title: 'Le mani allo specchio / Mirror hands',
    composer: 'Esercizio',
    level: 1,
    bpm: 66,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/h D4@2 | E4@3/h D4@2 | C4@1/w | C4@1/h D4@2 | E4@3/q F4@4 G4@5 F4@4 | E4@3/h D4@2 | C4@1/w'],
    L: ['C3@1/h B2@2 | A2@3/h B2@2 | C3@1/w | C3@1/h B2@2 | A2@3/q G2@4 F2@5 G2@4 | A2@3/h B2@2 | C3@1/w'],
  },
  {
    id: 'ex-together-steps',
    title: 'Insieme, piano piano / Together, step by step',
    composer: 'Esercizio',
    level: 1,
    bpm: 66,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/h D4@2 | E4@3/h D4@2 | C4@1/w | E4@3/h F4@4 | G4@5/h F4@4 | E4@3/h D4@2 | C4@1/w'],
    L: ['C3@5/h D3@4 | E3@3/h D3@4 | C3@5/w | E3@3/h F3@2 | G3@1/h F3@2 | E3@3/h D3@4 | C3@5/w'],
  },
  {
    id: 'ex-hold-and-play',
    title: 'Nota lunga e melodia / Hold and play',
    composer: 'Esercizio',
    level: 1,
    bpm: 70,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/q D4@2 E4@3 F4@4 | G4@5 F4@4 E4@3 D4@2 | C4@1 E4@3 G4@5 E4@3 | C4@1/w | E4@3/q D4@2 C4@1 D4@2 | E4@3 E4 E4/h | D4@2/q D4 E4@3 D4@2 | C4@1/w'],
    L: ['C3@5/w | G2/w | C3@5/w | C3/w | C3/w | C3/w | G2/w | C3/w'],
  },
  {
    id: 'ex-scale-c',
    title: 'Scala di Do maggiore / C major scale',
    composer: 'Esercizio',
    level: 2,
    bpm: 80,
    time: [4, 4],
    tags: ['exercise'],
    R: ['C4@1/q D4@2 E4@3 F4@1 | G4@2 A4@3 B4@4 C5@5 | B4@4 A4@3 G4@2 F4@1 | E4@3 D4@2 C4@1/h'],
    L: ['C3@5/q D3@4 E3@3 F3@2 | G3@1 A3@3 B3@2 C4@1 | B3@2 A3@3 G3@1 F3@2 | E3@3 D3@4 C3@5/h'],
  },
  {
    id: 'ode-to-joy',
    title: 'Inno alla gioia / Ode to Joy',
    composer: 'L. van Beethoven',
    level: 1,
    bpm: 100,
    time: [4, 4],
    R: [
      'E4@3/q E4 F4@4 G4@5 | G4 F4@4 E4@3 D4@2 | C4@1 C4 D4@2 E4@3 | E4@3/q. D4@2/e D4/h |' +
        ' E4@3/q E4 F4@4 G4@5 | G4 F4 E4 D4 | C4@1 C4 D4 E4 | D4@2/q. C4@1/e C4/h',
    ],
    L: ['C3/w | G2/w | C3/w | G2/w | C3/w | G2/w | C3/w | G2/h C3/h'],
  },
  {
    id: 'twinkle',
    title: 'Ah vous dirai-je, maman (Twinkle Twinkle)',
    composer: 'Tradizionale / W. A. Mozart',
    level: 1,
    bpm: 100,
    time: [4, 4],
    R: [
      'C4/q C4 G4 G4 | A4 A4 G4/h | F4/q F4 E4 E4 | D4 D4 C4/h | G4/q G4 F4 F4 | E4 E4 D4/h |' +
        ' G4/q G4 F4 F4 | E4 E4 D4/h | C4/q C4 G4 G4 | A4 A4 G4/h | F4/q F4 E4 E4 | D4 D4 C4/h',
    ],
    L: [
      'C3/w | F3/h C3/h | F3/h C3/h | G2/h C3/h | C3/h G2/h | C3/h G2/h |' +
        ' C3/h G2/h | C3/h G2/h | C3/w | F3/h C3/h | F3/h C3/h | G2/h C3/h',
    ],
  },
  {
    id: 'twinkle-easy',
    title: 'Twinkle facile / Easy Twinkle',
    composer: 'Tradizionale',
    level: 1,
    bpm: 90,
    time: [4, 4],
    R: [
      'C4/q C4 G4 G4 | A4 A4 G4/h | F4/q F4 E4 E4 | D4 D4 C4/h | G4/q G4 F4 F4 | E4 E4 D4/h |' +
        ' G4/q G4 F4 F4 | E4 E4 D4/h | C4/q C4 G4 G4 | A4 A4 G4/h | F4/q F4 E4 E4 | D4 D4 C4/h',
    ],
    L: ['C3/w | C3/w | F3/w | C3/w | C3/w | G2/w | C3/w | G2/w | C3/w | C3/w | F3/w | C3/w'],
  },
  {
    id: 'fra-martino',
    title: 'Fra Martino / Frère Jacques',
    composer: 'Tradizionale',
    level: 1,
    bpm: 110,
    time: [4, 4],
    R: ['C4/q D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4/h | E4/q F4 G4/h | G4/e A4 G4 F4 E4/q C4 | G4/e A4 G4 F4 E4/q C4 | C4 G3 C4/h | C4/q G3 C4/h'],
    L: ['C3/w | C3/w | C3/w | C3/w | C3/w | C3/w | C3/h G2/h | C3/w'],
  },
  {
    id: 'ex-legato-pedal',
    title: 'Pedale legato / Legato pedal',
    composer: 'Esercizio',
    level: 1,
    bpm: 60,
    time: [4, 4],
    pedal: 'bar',
    tags: ['exercise', 'pedal'],
    R: ['C4+E4+G4/w | C4+F4+A4/w | B3+D4+G4/w | C4+E4+G4/w | A3+C4+E4/w | A3+D4+F4/w | B3+D4+G4/w | C4+E4+G4/w'],
    L: ['C3/w | F2/w | G2/w | C3/w | A2/w | D3/w | G2/w | C3/w'],
  },
  {
    id: 'pop-progression',
    title: 'Giro pop Do–Lam–Fa–Sol / Pop progression',
    composer: 'Esercizio (I–vi–IV–V)',
    level: 2,
    bpm: 84,
    time: [4, 4],
    pedal: 'bar',
    tags: ['exercise', 'pedal'],
    R: [
      'C4+E4+G4/h C4+E4+G4 | C4+E4+A4/h C4+E4+A4 | C4+F4+A4/h C4+F4+A4 | B3+D4+G4/h B3+D4+G4 |' +
        ' C4+E4+G4/h C4+E4+G4 | C4+E4+A4/h C4+E4+A4 | C4+F4+A4/h C4+F4+A4 | B3+D4+G4/h C4+E4+G4',
    ],
    L: ['C3/w | A2/w | F2/w | G2/w | C3/w | A2/w | F2/w | G2/h C3/h'],
  },
  {
    id: 'minuet-g',
    title: 'Minuetto in Sol / Minuet in G',
    composer: 'C. Petzold (attr. J. S. Bach)',
    level: 3,
    bpm: 110,
    time: [3, 4],
    R: ['D5/q G4/e A4 B4 C5 | D5/q G4 G4 | E5/q C5/e D5 E5 F#5 | G5/q G4 G4 | C5/q D5/e C5 B4 A4 | B4/q C5/e B4 A4 G4 | F#4/q G4/e A4 B4 G4 | A4/h.'],
    L: ['G3+B3+D4/h A3/q | B3/h. | C4/h. | B3/h. | A3/h. | G3/h. | D4/q B3 G3 | D3/h.'],
  },
  {
    id: 'fur-elise',
    title: 'Per Elisa / Für Elise (tema)',
    composer: 'L. van Beethoven',
    level: 3,
    bpm: 66,
    time: [3, 8],
    pickup: 0.5,
    pedal: undefined,
    R: ['E5/s D#5 | E5 D#5 E5 B4 D5 C5 | A4/e r/s C4 E4 A4 | B4/e r/s E4 G#4 B4 | C5/e r/s E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4/e r/s C4 E4 A4 | B4/e r/s E4 C5 B4 | A4/q.'],
    L: ['r/e | r/q. | A2/s E3 A3 r/s r/e | E2/s E3 G#3 r/s r/e | A2/s E3 A3 r/s r/e | r/q. | A2/s E3 A3 r/s r/e | E2/s E3 G#3 r/s r/e | A2/s E3 A3 r/s r/e'],
  },
  {
    id: 'prelude-c',
    title: 'Preludio in Do / Prelude in C (BWV 846)',
    composer: 'J. S. Bach',
    level: 3,
    bpm: 66,
    time: [4, 4],
    pedal: 'bar',
    tags: ['pedal'],
    R: [
      'r/e G4/s C5 E5 G4 C5 E5 r/e G4/s C5 E5 G4 C5 E5 | r/e A4/s D5 F5 A4 D5 F5 r/e A4/s D5 F5 A4 D5 F5 |' +
        ' r/e G4/s D5 F5 G4 D5 F5 r/e G4/s D5 F5 G4 D5 F5 | r/e G4/s C5 E5 G4 C5 E5 r/e G4/s C5 E5 G4 C5 E5',
    ],
    L: [
      'C4/h C4 | C4/h C4 | B3/h B3 | C4/h C4',
      'r/s E4/q.. r/s E4/q.. | r/s D4/q.. r/s D4/q.. | r/s D4/q.. r/s D4/q.. | r/s E4/q.. r/s E4/q..',
    ],
  },
];

let cache: Song[] | null = null;

export function builtinSongs(): Song[] {
  if (!cache) cache = SPECS.map(buildSong);
  return cache;
}
