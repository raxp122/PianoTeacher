import { inputBus } from './bus';

/**
 * Play with the computer keyboard (handy for testing without the piano).
 * Two zones laid out like a piano (white keys on one row, black keys on the
 * row above), using physical key positions so any layout works (Italian
 * included: ò and , . -):
 *
 *   Left hand   black:  2 3   5 6 7   9 0        Right hand  black:  S D   G H J   L ò
 *               white: Q W E R T Y U I O P                   white: Z X C V B N M , . -
 *                      C D E F G A B C D E                          C D E F G A B C D E
 *
 * Shift+↓/↑ = left-hand octave, Shift+←/→ = right-hand octave, Space = pedal.
 *
 * While practising a song, a "resolver" can redirect a key to the notes the
 * song expects with the same name (any octave) for that hand.
 */
export type Zone = 'L' | 'R';

const LEFT: Record<string, number> = {
  KeyQ: 0, Digit2: 1, KeyW: 2, Digit3: 3, KeyE: 4, KeyR: 5, Digit5: 6, KeyT: 7, Digit6: 8, KeyY: 9, Digit7: 10,
  KeyU: 11, KeyI: 12, Digit9: 13, KeyO: 14, Digit0: 15, KeyP: 16,
};
const RIGHT: Record<string, number> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10,
  KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
};
/** Letters as printed on an Italian keyboard for codes that differ. */
const LABEL: Record<string, string> = { Comma: ',', Period: '.', Slash: '-', Semicolon: 'ò' };

export const DEFAULT_BASES: Record<Zone, number> = { L: 48, R: 60 };
const base: Record<Zone, number> = { ...DEFAULT_BASES };
/** Physical key -> pitches it is currently holding. */
const active = new Map<string, number[]>();
type Resolver = (pitch: number, zone: Zone) => number[];
let resolver: Resolver | null = null;
let lastUse = 0;

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

const clampC = (c: number) => Math.max(24, Math.min(96, Math.round(c / 12) * 12));

export function getKeyboardBases(): Record<Zone, number> {
  return { ...base };
}

export function setKeyboardBase(zone: Zone, c: number) {
  base[zone] = clampC(c);
}

/** Redirect keys (e.g. to the octave the song expects). Pass null to reset. */
export function setKeyboardResolver(r: Resolver | null) {
  resolver = r;
}

/** Pitch -> key letters for the current octaves (to label the on-screen keys). */
export function keyboardLabels(): Map<number, string[]> {
  const m = new Map<number, string[]>();
  for (const [zone, layout] of [['L', LEFT], ['R', RIGHT]] as const) {
    for (const [code, off] of Object.entries(layout)) {
      const p = base[zone] + off;
      const l = LABEL[code] ?? code.replace('Key', '').replace('Digit', '');
      m.set(p, [...(m.get(p) ?? []), l]);
    }
  }
  return m;
}

/** Was the computer keyboard used to play recently? */
export function keyboardInUse(withinMs = 10 * 60 * 1000) {
  return lastUse > 0 && performance.now() - lastUse < withinMs;
}

export function attachComputerKeyboard(): () => void {
  const down = (e: KeyboardEvent) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.shiftKey && e.code.startsWith('Arrow')) {
      e.preventDefault();
      if (e.code === 'ArrowLeft') setKeyboardBase('R', base.R - 12);
      if (e.code === 'ArrowRight') setKeyboardBase('R', base.R + 12);
      if (e.code === 'ArrowDown') setKeyboardBase('L', base.L - 12);
      if (e.code === 'ArrowUp') setKeyboardBase('L', base.L + 12);
      lastUse = performance.now();
      return;
    }
    if (e.code === 'Space') { e.preventDefault(); inputBus.pedal(127, 'keyboard'); return; }
    const zone: Zone | null = e.code in LEFT ? 'L' : e.code in RIGHT ? 'R' : null;
    if (!zone || e.repeat || active.has(e.code)) return;
    lastUse = performance.now();
    const raw = base[zone] + (zone === 'L' ? LEFT : RIGHT)[e.code];
    const resolved = resolver?.(raw, zone);
    const pitches = resolved && resolved.length ? resolved : [raw];
    active.set(e.code, pitches);
    for (const p of pitches) inputBus.noteOn(p, 90, 'keyboard');
  };
  const up = (e: KeyboardEvent) => {
    if (e.code === 'Space') { inputBus.pedal(0, 'keyboard'); return; }
    const pitches = active.get(e.code);
    if (!pitches) return;
    active.delete(e.code);
    for (const p of pitches) {
      // Another key may still hold the same pitch (resolved notes).
      if (![...active.values()].some((ps) => ps.includes(p))) inputBus.noteOff(p, 'keyboard');
    }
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
