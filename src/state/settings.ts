import type { NoteNaming } from '../core/notes';
import { createStore } from './store';

export type Lang = 'it' | 'en';
export type Theme = 'auto' | 'dark' | 'light';
export type Accent = 'violet' | 'blue' | 'teal' | 'orange' | 'pink';

export interface Settings {
  lang: Lang;
  naming: NoteNaming;
  theme: Theme;
  accent: Accent;
  /** Play the app's synth when you press a key (off if the piano makes sound itself). */
  echoInput: boolean;
  /** Where song playback / accompaniment is sounded. */
  playbackTarget: 'app' | 'piano' | 'both';
  midiOutputId: string | null;
  /** Piano voice for the app's parts (MIDI program; -1 = panel voice). */
  pianoVoice: number;
  /** Volume of the app's parts on the piano (CC7, 0..127). */
  pianoVoiceVol: number;
  showKeyLabels: boolean;
  volume: number;
  micMode: 'mono' | 'poly';
  micSensitivity: number;
  micLatencyMs: number;
  /** Keep the screen awake while practising. */
  keepAwake: boolean;
  /** Computer keyboard: snap keys to the octave the song expects. */
  keyboardFollow: boolean;
  /** Show computer-keyboard letters on the on-screen keys. */
  computerKeyLabels: 'auto' | 'always' | 'never';
  /** Player view: falling notes or scrolling sheet. */
  playerView: 'falling' | 'sheet' | 'score';
  /** Volume of the original recording under songs made from an mp3 (0 = off). */
  backingVolume: number;
  /** Suggest fingering for notes that have none. */
  suggestFingering: boolean;
  /** Measured input latency (ms) subtracted from every note/pedal timing. */
  inputLatencyMs: number;
  /** Control the player from the piano (top C, bottom A, multi-taps). */
  pianoCommands: boolean;
  /** Widest comfortable stretch, thumb to little finger, in semitones. */
  reachL: number;
  reachR: number;
  /** Move notes a hand can't reach to the other hand when it's free. */
  adaptHands: boolean;
  /** "App in the middle": Local Control off, the app sends your keys back to the piano. */
  thru: boolean;
  /** With the app in the middle, in the player: every key / only right notes / any key plays the next note. */
  thruPlay: 'normal' | 'guard' | 'easy';
}

export const settings = createStore<Settings>('pt.settings', {
  lang: navigator.language?.startsWith('it') ? 'it' : 'en',
  naming: 'solfege',
  theme: 'auto',
  accent: 'violet',
  echoInput: false,
  playbackTarget: 'app',
  midiOutputId: null,
  pianoVoice: -1,
  pianoVoiceVol: 100,
  showKeyLabels: true,
  volume: 0.6,
  micMode: 'poly',
  micSensitivity: 1,
  micLatencyMs: 20,
  inputLatencyMs: 0,
  pianoCommands: true,
  reachL: 13,
  reachR: 13,
  adaptHands: true,
  keepAwake: true,
  keyboardFollow: true,
  computerKeyLabels: 'auto',
  playerView: 'falling',
  backingVolume: 0.8,
  suggestFingering: true,
  thru: false,
  thruPlay: 'guard',
});

// Migration: the mic now measures its own analysis delay, so the old
// default compensation (80 ms) would double-count it.
if (settings.get().micLatencyMs === 80) settings.set({ micLatencyMs: 20 });
