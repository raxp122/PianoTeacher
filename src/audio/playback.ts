import { midi } from '../input/midi';
import type { SongNote } from '../songs/types';
import { settings } from '../state/settings';
import { synth } from './synth';
import { APP_CHANNEL, appChannel } from './pianoVoices';

function targets() {
  const target = settings.get().playbackTarget;
  const piano = (target === 'piano' || target === 'both') && midi.hasOutput;
  const app = target === 'app' || target === 'both' || !piano;
  return { app, piano };
}

/** Sound a song note on the app synth and/or the piano, per settings. */
export function playSongNote(n: SongNote, speed: number, delaySec = 0) {
  const dur = n.duration / speed;
  const { app, piano } = targets();
  if (app) synth.playHeld(n.pitch, n.velocity, dur, `auto:${n.pitch}`, delaySec);
  if (piano) midi.send(n.pitch, n.velocity, dur * 1000, appChannel(), delaySec * 1000);
}

/**
 * The app presses / releases the sustain pedal. It always goes to the piano
 * when a MIDI output is set, whatever plays the song: the notes you play
 * sound on the piano, so that's where the pedal has to be.
 */
export function autoPedal(down: boolean) {
  const { app } = targets();
  if (app || settings.get().echoInput) synth.setSustain(down);
  if (midi.hasOutput) {
    midi.sendCC(64, down ? 127 : 0);
    if (appChannel() === APP_CHANNEL) midi.sendCC(64, down ? 127 : 0, APP_CHANNEL);
  }
}

export function silenceAll() {
  synth.allOff();
  synth.setSustain(false);
  if (midi.hasOutput) { midi.sendCC(64, 0); midi.sendCC(64, 0, APP_CHANNEL); }
  midi.allNotesOff();
}
