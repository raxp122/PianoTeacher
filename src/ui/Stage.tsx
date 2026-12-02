import { useEffect, useRef } from 'react';
import { hitTestKey, layoutKeys, type KeyRect } from '../core/keyboardLayout';
import { noteName, type NoteNaming } from '../core/notes';
import { inputBus } from '../input/bus';
import { keyboardInUse, keyboardLabels } from '../input/computerKeyboard';
import { settings } from '../state/settings';

export type Hand = 'L' | 'R';

export interface StageColors {
  bg: string;
  line: string;
  left: string;
  right: string;
  ok: string;
  bad: string;
  white: string;
  black: string;
  muted: string;
  text: string;
}

export interface StageView {
  width: number;
  height: number;
  /** Height of the falling-notes area (the keyboard sits below it). */
  noteAreaHeight: number;
  keys: KeyRect[];
  keyMap: Map<number, KeyRect>;
  colors: StageColors;
  dpr: number;
}

export interface Scene {
  draw(ctx: CanvasRenderingContext2D, view: StageView): void;
  /** Keys that should be pressed right now, and by which hand. */
  keyHints(): Map<number, Hand>;
  /** Keys the app is currently playing by itself (other hand / listen mode). */
  autoKeys?(): Map<number, Hand>;
}

interface Props {
  range: [number, number];
  scene?: Scene;
  naming: NoteNaming;
  labels: boolean;
  /** Keyboard height as a fraction of the stage (1 = keyboard only). */
  keyboardFraction?: number;
}

function readColors(el: HTMLElement): StageColors {
  const s = getComputedStyle(el);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    bg: v('--stage-bg'), line: v('--stage-line'), left: v('--left'), right: v('--accent'),
    ok: v('--ok'), bad: v('--bad'), white: v('--key-white'), black: v('--key-black'),
    muted: v('--muted'), text: v('--text'),
  };
}

export function Stage({ range, scene, naming, labels, keyboardFraction = 0.28 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ range, scene, naming, labels, keyboardFraction });
  propsRef.current = { range, scene, naming, labels, keyboardFraction };
  const viewRef = useRef<StageView | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let colors = readColors(wrap);
    let colorTick = 0;
    let lastKey = '';

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { range, scene, naming, labels, keyboardFraction } = propsRef.current;
      const dpr = window.devicePixelRatio || 1;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w === 0 || h === 0) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      if (++colorTick % 30 === 0) colors = readColors(wrap);
      const kbH = keyboardFraction >= 1 ? h : Math.min(Math.max(90, h * keyboardFraction), 220, h);
      const key = `${range[0]}-${range[1]}-${w}`;
      if (!viewRef.current || lastKey !== key) {
        const keys = layoutKeys(range[0], range[1], w);
        viewRef.current = {
          width: w, height: h, noteAreaHeight: h - kbH, keys,
          keyMap: new Map(keys.map((k) => [k.pitch, k])), colors, dpr,
        };
        lastKey = key;
      }
      const view = viewRef.current;
      view.height = h;
      view.noteAreaHeight = h - kbH;
      view.colors = colors;
      view.dpr = dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, w, h);
      if (scene && view.noteAreaHeight > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, view.noteAreaHeight);
        ctx.clip();
        scene.draw(ctx, view);
        ctx.restore();
      }
      drawKeyboard(ctx, view, kbH, scene, naming, labels);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Pointer / touch playing on the on-screen keyboard (multi-touch aware).
  useEffect(() => {
    const canvas = canvasRef.current!;
    const pointers = new Map<number, number>();
    const pitchAt = (e: PointerEvent) => {
      const view = viewRef.current;
      if (!view) return null;
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top - view.noteAreaHeight;
      if (y < 0) return null;
      return hitTestKey(view.keys, x, y, view.height - view.noteAreaHeight);
    };
    const down = (e: PointerEvent) => {
      const p = pitchAt(e);
      if (p === null) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      inputBus.noteOn(p, 85, 'pointer');
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = pitchAt(e);
      const prev = pointers.get(e.pointerId)!;
      if (p === prev) return;
      inputBus.noteOff(prev, 'pointer');
      if (p === null) { pointers.delete(e.pointerId); return; }
      pointers.set(e.pointerId, p);
      inputBus.noteOn(p, 85, 'pointer');
    };
    const up = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (p === undefined) return;
      pointers.delete(e.pointerId);
      inputBus.noteOff(p, 'pointer');
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
  }, []);

  return (
    <div className="stage" ref={wrapRef}>
      <canvas ref={canvasRef} />
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.closePath();
}

function drawKeyboard(
  ctx: CanvasRenderingContext2D,
  view: StageView,
  kbH: number,
  scene: Scene | undefined,
  naming: NoteNaming,
  labels: boolean,
) {
  const top = view.height - kbH;
  const c = view.colors;
  const hints = scene?.keyHints() ?? new Map<number, Hand>();
  const autos = scene?.autoKeys?.() ?? new Map<number, Hand>();
  const held = inputBus.held;
  const hasHints = hints.size > 0;
  const handColor = (h: Hand) => (h === 'L' ? c.left : c.right);

  const fillFor = (pitch: number, base: string): { fill: string; strong: boolean } => {
    if (held.has(pitch)) {
      if (!scene) return { fill: c.right, strong: true };
      if (hints.has(pitch)) return { fill: c.ok, strong: true };
      return { fill: hasHints ? c.bad : c.right, strong: true };
    }
    const hint = hints.get(pitch);
    if (hint) return { fill: handColor(hint), strong: false };
    const auto = autos.get(pitch);
    if (auto) return { fill: handColor(auto), strong: false };
    return { fill: base, strong: false };
  };

  // Computer-keyboard letters on the mapped keys (desktop, or once used).
  const mode = settings.get().computerKeyLabels;
  const showLetters = mode === 'always' || (mode === 'auto' && (FINE_POINTER || keyboardInUse()));
  const letters = showLetters ? keyboardLabels() : null;

  // Accent line on top of the keyboard.
  ctx.fillStyle = c.line;
  ctx.fillRect(0, top - 2, view.width, 2);

  const blackH = kbH * 0.62;
  ctx.font = `${Math.max(9, Math.min(12, view.keys[0]?.w * 0.42 || 11))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (const k of view.keys) {
    if (k.black) continue;
    const { fill, strong } = fillFor(k.pitch, c.white);
    ctx.fillStyle = c.white;
    roundRect(ctx, k.x + 0.5, top, k.w - 1, kbH - 1, 4);
    ctx.fill();
    if (fill !== c.white) {
      ctx.globalAlpha = strong ? 0.9 : 0.55;
      ctx.fillStyle = fill;
      roundRect(ctx, k.x + 0.5, top, k.w - 1, kbH - 1, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (labels && (k.pitch % 12 === 0 || k.w > 26)) {
      ctx.fillStyle = k.pitch % 12 === 0 ? '#555' : '#999';
      const label = k.pitch % 12 === 0 ? noteName(k.pitch, naming) : noteName(k.pitch, naming, false);
      if (k.w > 14) ctx.fillText(label, k.x + k.w / 2, top + kbH - 8);
    }
  }
  if (letters) drawLetters(ctx, view, top, kbH, blackH, letters, false);
  for (const k of view.keys) {
    if (!k.black) continue;
    const { fill, strong } = fillFor(k.pitch, c.black);
    ctx.fillStyle = c.black;
    roundRect(ctx, k.x, top, k.w, blackH, 3);
    ctx.fill();
    if (fill !== c.black) {
      ctx.globalAlpha = strong ? 0.95 : 0.75;
      ctx.fillStyle = fill;
      roundRect(ctx, k.x + 1, top, k.w - 2, blackH - 1, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  if (letters) drawLetters(ctx, view, top, kbH, blackH, letters, true);
}

const FINE_POINTER = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches;

function drawLetters(
  ctx: CanvasRenderingContext2D,
  view: StageView,
  top: number,
  kbH: number,
  blackH: number,
  letters: Map<number, string[]>,
  black: boolean,
) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (const k of view.keys) {
    if (k.black !== black) continue;
    const ls = letters.get(k.pitch);
    if (!ls || k.w < 9) continue;
    const cx = k.x + k.w / 2;
    const r = Math.min(8, k.w / 2 - 1);
    ls.forEach((l, i) => {
      const cy = (black ? top + blackH - 12 : top + Math.min(kbH - 26, blackH + 14)) - i * 15;
      ctx.fillStyle = black ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.07)';
      ctx.beginPath();
      ctx.roundRect(cx - r, cy - 7, r * 2, 13, 3);
      ctx.fill();
      ctx.fillStyle = black ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.55)';
      ctx.fillText(l, cx, cy + 3);
    });
  }
  ctx.restore();
}
