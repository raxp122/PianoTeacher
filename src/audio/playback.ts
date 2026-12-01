import { midi } from '../input/midi';
import type { SongNote } from '../songs/types';
import { settings } from '../state/settings';
import { synth } from './synth';

/** Sound a song note on the app synth and/or the piano, per settings. */
export function playSongNote(n: SongNote, speed: number) {
  const dur = n.duration / speed;
  const target = settings.get().playbackTarget;
  const piano = (target === 'piano' || target === 'both') && midi.hasOutput;
  const app = target === 'app' || target === 'both' || !piano;
  if (app) synth.play(n.pitch, n.velocity, dur, `auto:${n.pitch}`);
  if (piano) midi.send(n.pitch, n.velocity, dur * 1000);
}

export function silenceAll() {
  synth.allOff();
  midi.allNotesOff();
}
