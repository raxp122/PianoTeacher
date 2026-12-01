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
  showKeyLabels: boolean;
  volume: number;
  micMode: 'mono' | 'poly';
  micSensitivity: number;
  micLatencyMs: number;
  /** Keep the screen awake while practising. */
  keepAwake: boolean;
}

export const settings = createStore<Settings>('pt.settings', {
  lang: navigator.language?.startsWith('it') ? 'it' : 'en',
  naming: 'solfege',
  theme: 'auto',
  accent: 'violet',
  echoInput: false,
  playbackTarget: 'app',
  midiOutputId: null,
  showKeyLabels: true,
  volume: 0.6,
  micMode: 'poly',
  micSensitivity: 1,
  micLatencyMs: 80,
  keepAwake: true,
});
