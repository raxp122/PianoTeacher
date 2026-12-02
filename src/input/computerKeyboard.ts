import { inputBus } from './bus';

/**
 * Lets you play with the computer keyboard (handy for testing without the
 * piano). Two rows, like a tracker: A W S E D F T G Y H U J K O L P ; '
 * Z / X shift octave, space = sustain pedal.
 *
 * While practising a song, a "resolver" can redirect a key to the notes the
 * song expects with the same name (any octave), so the 1½ octaves of the
 * computer keyboard can play both hands of any piece.
 */
const LAYOUT: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15,
  Semicolon: 16, Quote: 17,
};

const LABEL: Record<string, string> = { Semicolon: ';', Quote: "'" };

let baseOctaveC = 60;
/** Physical key -> pitches it is currently holding. */
const active = new Map<string, number[]>();
type Resolver = (pitch: number) => number[];
let resolver: Resolver | null = null;
let lastUse = 0;

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export function getKeyboardBase() {
  return baseOctaveC;
}

export function setKeyboardBase(c: number) {
  baseOctaveC = Math.max(24, Math.min(96, Math.round(c / 12) * 12));
}

/** Redirect keys (e.g. to the octave the song expects). Pass null to reset. */
export function setKeyboardResolver(r: Resolver | null) {
  resolver = r;
}

/** Pitch -> key letter for the current octave (to label the on-screen keys). */
export function keyboardLabels(): Map<number, string> {
  const m = new Map<number, string>();
  for (const [code, off] of Object.entries(LAYOUT)) m.set(baseOctaveC + off, LABEL[code] ?? code.replace('Key', ''));
  return m;
}

/** Was the computer keyboard used to play recently? */
export function keyboardInUse(withinMs = 10 * 60 * 1000) {
  return lastUse > 0 && performance.now() - lastUse < withinMs;
}

export function attachComputerKeyboard(): () => void {
  const down = (e: KeyboardEvent) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyZ') { setKeyboardBase(baseOctaveC - 12); return; }
    if (e.code === 'KeyX') { setKeyboardBase(baseOctaveC + 12); return; }
    if (e.code === 'Space') { e.preventDefault(); inputBus.pedal(127, 'keyboard'); return; }
    const offset = LAYOUT[e.code];
    if (offset === undefined || e.repeat || active.has(e.code)) return;
    lastUse = performance.now();
    const raw = baseOctaveC + offset;
    const resolved = resolver?.(raw);
    const pitches = resolved && resolved.length ? resolved : [raw];
    active.set(e.code, pitches);
    for (const p of pitches) inputBus.noteOn(p, 90, 'keyboard');
  };
  const up = (e: KeyboardEvent) => {
    if (e.code === 'Space') { inputBus.pedal(0, 'keyboard'); return; }
    const pitches = active.get(e.code);
    if (!pitches) return;
    active.delete(e.code);
    for (const p of pitches) inputBus.noteOff(p, 'keyboard');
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
