import { midi } from '../input/midi';
import type { SongNote } from '../songs/types';
import { settings } from '../state/settings';
import { synth } from './synth';

function targets() {
  const target = settings.get().playbackTarget;
  const piano = (target === 'piano' || target === 'both') && midi.hasOutput;
  const app = target === 'app' || target === 'both' || !piano;
  return { app, piano };
}

/** Sound a song note on the app synth and/or the piano, per settings. */
export function playSongNote(n: SongNote, speed: number) {
  const dur = n.duration / speed;
  const { app, piano } = targets();
  if (app) synth.playHeld(n.pitch, n.velocity, dur, `auto:${n.pitch}`);
  if (piano) midi.send(n.pitch, n.velocity, dur * 1000);
}

/** The app presses / releases the sustain pedal (synth and piano). */
export function autoPedal(down: boolean) {
  const { app, piano } = targets();
  if (app) synth.setSustain(down);
  if (piano) midi.sendCC(64, down ? 127 : 0);
}

export function silenceAll() {
  synth.allOff();
  synth.setSustain(false);
  if (midi.hasOutput) midi.sendCC(64, 0);
  midi.allNotesOff();
}
