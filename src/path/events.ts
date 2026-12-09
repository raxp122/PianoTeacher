/** "An activity was completed" events, used by the guided path to tick steps. */
export type DoneEvent =
  | { kind: 'song'; songId: string; hands: 'both' | 'L' | 'R'; mode: 'wait' | 'rhythm'; speed: number; accuracy: number; pedal: number | null }
  | { kind: 'reading'; clefMode: 'treble' | 'bass' | 'both'; ledger: number; accidentals: boolean; anyOctave: boolean; accuracy: number }
  | { kind: 'theory'; what: 'intervals' | 'chords'; mode: 'recognize' | 'play' | 'ear'; all: boolean; inversions: boolean; accuracy: number }
  | { kind: 'keys'; all: boolean; minor: boolean; accuracy: number }
  | { kind: 'rhythm'; level: number; accuracy: number }
  | { kind: 'dictation'; level: number; accuracy: number }
  | { kind: 'sight'; level: number; hands: 'R' | 'L' | 'B'; mode: 'wait' | 'rhythm'; accuracy: number };

type Listener = (e: DoneEvent) => void;
const listeners = new Set<Listener>();

export function onDone(l: Listener) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function emitDone(e: DoneEvent) {
  for (const l of listeners) l(e);
}
