import { settings } from '../state/settings';

const dict = {
  appName: { it: 'PianoTeacher', en: 'PianoTeacher' },
  navLibrary: { it: 'Brani', en: 'Songs' },
  navFree: { it: 'Suona libero', en: 'Free play' },
  navSettings: { it: 'Impostazioni', en: 'Settings' },
  midiConnect: { it: 'Collega piano', en: 'Connect piano' },
  midiConnected: { it: 'Piano collegato', en: 'Piano connected' },
  midiNoDevice: { it: 'Nessun dispositivo MIDI', en: 'No MIDI device' },
  midiDenied: { it: 'Accesso MIDI negato', en: 'MIDI access denied' },
  midiUnsupported: { it: 'MIDI non supportato da questo browser', en: 'MIDI not supported by this browser' },
  midiUnsupportedHelp: {
    it: 'Il cavo MIDI funziona con Chrome o Edge su computer e Android. Su iPad/iPhone tutti i browser (anche Chrome) usano il motore di Safari, che non supporta Web MIDI: usa il portatile, oppure un browser per iOS con supporto MIDI come "Web MIDI Browser". Intanto puoi usare la tastiera del computer o toccare i tasti.',
    en: 'The MIDI cable works with Chrome or Edge on computers and Android. On iPad/iPhone every browser (Chrome too) uses Safari\'s engine, which has no Web MIDI: use a laptop, or an iOS browser with MIDI support such as "Web MIDI Browser". Meanwhile you can use the computer keyboard or tap the keys.',
  },
  freeTitle: { it: 'Suona libero', en: 'Free play' },
  freeHint: {
    it: 'Suona qualcosa: ti dico note, intervalli e accordi. Senza piano? Tasti A W S E D F T G Y H U J K · Z/X cambiano ottava · Spazio = pedale.',
    en: 'Play something: I\'ll name notes, intervals and chords. No piano? Keys A W S E D F T G Y H U J K · Z/X change octave · Space = pedal.',
  },
  noNotes: { it: 'Premi un tasto…', en: 'Press a key…' },
  pedal: { it: 'Pedale', en: 'Pedal' },
  settingsTitle: { it: 'Impostazioni', en: 'Settings' },
  language: { it: 'Lingua', en: 'Language' },
  noteNaming: { it: 'Nomi delle note', en: 'Note names' },
  theme: { it: 'Tema', en: 'Theme' },
  themeAuto: { it: 'Automatico', en: 'Automatic' },
  themeDark: { it: 'Scuro', en: 'Dark' },
  themeLight: { it: 'Chiaro', en: 'Light' },
  accent: { it: 'Colore', en: 'Color' },
  echoInput: { it: 'Suona i tasti premuti con il suono dell\'app', en: 'Sound pressed keys with the app\'s synth' },
  echoInputHelp: {
    it: 'Lascialo spento se senti già il piano (o se suona in cuffia dal piano).',
    en: 'Leave off if you already hear the piano itself.',
  },
  playbackTarget: { it: 'Riproduzione brani e accompagnamento', en: 'Song playback and accompaniment' },
  targetApp: { it: 'Suono dell\'app', en: 'App sound' },
  targetPiano: { it: 'Sul piano (MIDI OUT)', en: 'On the piano (MIDI OUT)' },
  targetBoth: { it: 'Entrambi', en: 'Both' },
  midiOutput: { it: 'Uscita MIDI verso il piano', en: 'MIDI output to the piano' },
  none: { it: 'Nessuna', en: 'None' },
  keyLabels: { it: 'Mostra i nomi sui tasti', en: 'Show names on keys' },
  volume: { it: 'Volume app', en: 'App volume' },
  devices: { it: 'Dispositivi', en: 'Devices' },
  inputs: { it: 'Ingressi', en: 'Inputs' },
  outputs: { it: 'Uscite', en: 'Outputs' },
  appearance: { it: 'Aspetto', en: 'Appearance' },
  sound: { it: 'Suono', en: 'Sound' },
  testOutput: { it: 'Prova', en: 'Test' },
} satisfies Record<string, { it: string; en: string }>;

export type TKey = keyof typeof dict;

export function t(key: TKey): string {
  return dict[key][settings.get().lang];
}

export function useT() {
  const { lang } = settings.use();
  return (key: TKey) => dict[key][lang];
}
