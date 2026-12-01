import { inputBus } from './bus';

/**
 * Lets you play with the computer keyboard (handy for testing without the
 * piano). Two rows, like a tracker: A W S E D F T G Y H U J K O L P ; '
 * Z / X shift octave, space = sustain pedal.
 */
const LAYOUT: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15,
  Semicolon: 16, Quote: 17,
};

let baseOctaveC = 60;
const active = new Map<string, number>();

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export function getKeyboardBase() {
  return baseOctaveC;
}

export function attachComputerKeyboard(): () => void {
  const down = (e: KeyboardEvent) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyZ') { baseOctaveC = Math.max(24, baseOctaveC - 12); return; }
    if (e.code === 'KeyX') { baseOctaveC = Math.min(96, baseOctaveC + 12); return; }
    if (e.code === 'Space') { e.preventDefault(); inputBus.pedal(127, 'keyboard'); return; }
    const offset = LAYOUT[e.code];
    if (offset === undefined || e.repeat || active.has(e.code)) return;
    const pitch = baseOctaveC + offset;
    active.set(e.code, pitch);
    inputBus.noteOn(pitch, 90, 'keyboard');
  };
  const up = (e: KeyboardEvent) => {
    if (e.code === 'Space') { inputBus.pedal(0, 'keyboard'); return; }
    const pitch = active.get(e.code);
    if (pitch === undefined) return;
    active.delete(e.code);
    inputBus.noteOff(pitch, 'keyboard');
  };
  const blur = () => {
    active.clear();
    inputBus.releaseAll('keyboard');
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
  };
}
