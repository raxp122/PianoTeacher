import { inputBus } from '../input/bus';
import { mic } from '../input/mic';
import { recorder } from './recordings';
import { settings } from './settings';

/**
 * Keeps the screen (and the Mac) awake while you practise. Notes from the
 * MIDI cable or the microphone don't count as "activity" for the OS, so we
 * hold a Screen Wake Lock while a song plays, the mic is on, you're
 * recording, or for a while after the last note you played.
 */
const IDLE_MS = 15 * 60 * 1000;

let lock: WakeLockSentinel | null = null;
let lastActivity = 0;
let songPlaying = false;
let requesting = false;

export function setSongPlaying(v: boolean) {
  songPlaying = v;
  void evaluate();
}

function wanted(): boolean {
  if (!settings.get().keepAwake || document.visibilityState !== 'visible') return false;
  return songPlaying || mic.active || recorder.recording || performance.now() - lastActivity < IDLE_MS;
}

async function evaluate() {
  if (!('wakeLock' in navigator)) return;
  const want = wanted();
  if (want && !lock && !requesting) {
    requesting = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } catch {
      lock = null; // e.g. battery saver or page not visible
    } finally {
      requesting = false;
    }
  } else if (!want && lock) {
    const l = lock;
    lock = null;
    await l.release().catch(() => {});
  }
}

export function startWakeLockManager(): () => void {
  const offInput = inputBus.subscribe(() => {
    const first = performance.now() - lastActivity > 5000;
    lastActivity = performance.now();
    if (first || !lock) void evaluate();
  });
  // The browser drops the lock when the tab is hidden: take it again on return.
  const onVis = () => void evaluate();
  document.addEventListener('visibilitychange', onVis);
  const offSettings = settings.subscribe(() => void evaluate());
  const id = window.setInterval(() => void evaluate(), 30_000);
  return () => {
    offInput();
    offSettings();
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(id);
    void lock?.release();
    lock = null;
  };
}
