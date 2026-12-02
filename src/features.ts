/**
 * Feature switches.
 *
 * mic: microphone note recognition. Turned off: on a real piano it was not
 * reliable enough and caused more frustration than help. The analyser
 * (src/audio/micAnalyzer.ts) and its benchmark stay in the code base, so it
 * can be revisited later; with the switch off nothing of it is shown.
 */
export const FEATURES = {
  mic: false,
} as const;
