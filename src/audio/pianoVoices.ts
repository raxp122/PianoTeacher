import { midi } from '../input/midi';
import { settings } from '../state/settings';

/**
 * Voices a Yamaha digital piano (P-series) can play on MIDI program change.
 * Numbers are General MIDI programs, which Yamaha pianos map to their own
 * voices; use the voice test to hear which ones your piano really has.
 */
export interface PianoVoice { program: number; it: string; en: string }

export const PIANO_VOICES: PianoVoice[] = [
  { program: 0, it: 'Pianoforte a coda', en: 'Grand piano' },
  { program: 1, it: 'Pianoforte brillante', en: 'Bright piano' },
  { program: 4, it: 'Piano elettrico 1', en: 'Electric piano 1' },
  { program: 5, it: 'Piano elettrico 2', en: 'Electric piano 2' },
  { program: 6, it: 'Clavicembalo', en: 'Harpsichord' },
  { program: 11, it: 'Vibrafono', en: 'Vibraphone' },
  { program: 16, it: 'Organo jazz', en: 'Jazz organ' },
  { program: 19, it: 'Organo a canne', en: 'Pipe organ' },
  { program: 48, it: 'Archi', en: 'Strings' },
  { program: 32, it: 'Basso', en: 'Bass' },
];

/** -1 = the voice chosen on the piano's panel (channel 1, no program change). */
export const PANEL_VOICE = -1;
/** Channel (0-based) used for the app's parts when a voice is chosen: 2 on the piano's display. */
export const APP_CHANNEL = 1;

let sentFor = '';

/** Channel for the app's notes; sends program and volume to the piano when they change. */
export function appChannel(): number {
  const { pianoVoice, pianoVoiceVol, midiOutputId } = settings.get();
  if (pianoVoice === PANEL_VOICE || !midi.hasOutput) return 0;
  const key = `${midiOutputId}:${pianoVoice}:${pianoVoiceVol}`;
  if (key !== sentFor) {
    midi.programChange(pianoVoice, APP_CHANNEL);
    midi.sendCC(7, pianoVoiceVol, APP_CHANNEL);
    sentFor = key;
  }
  return APP_CHANNEL;
}

/** Forget what was sent (e.g. after a new output or a reset). */
export function resetVoiceCache() { sentFor = ''; }

/** Short phrase on the piano with a voice, to hear it. */
export function testVoice(program: number) {
  if (!midi.hasOutput) return;
  const ch = program === PANEL_VOICE ? 0 : APP_CHANNEL;
  if (program !== PANEL_VOICE) {
    midi.programChange(program, ch);
    midi.sendCC(7, settings.get().pianoVoiceVol, ch);
    resetVoiceCache();
  }
  const base = program === 32 ? 36 : 60; // bass an octave or two lower
  [0, 4, 7, 12].forEach((s, i) => midi.send(base + s, 90, 380, ch, i * 220));
  midi.send(base, 80, 1100, ch, 4 * 220);
  midi.send(base + 4, 80, 1100, ch, 4 * 220);
  midi.send(base + 7, 80, 1100, ch, 4 * 220);
}
