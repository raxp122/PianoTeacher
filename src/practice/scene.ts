import { noteName, type NoteNaming } from '../core/notes';
import type { Hand } from '../songs/types';
import type { Scene, StageView } from '../ui/Stage';
import { R, type PracticeEngine } from './engine';

/** Seconds of real time visible above the keyboard. */
const VISIBLE_SEC = 2.6;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

export class FallingNotesScene implements Scene {
  constructor(
    private engine: PracticeEngine,
    private opts: () => { naming: NoteNaming; labels: boolean; pedalDown: boolean; pedalText: [string, string] },
  ) {}

  keyHints() {
    return this.engine.hints();
  }

  autoKeys() {
    const m = new Map<number, Hand>();
    const e = this.engine;
    const t = e.time;
    const notes = e.song.notes;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.time > t) break;
      if (e.results[i] === R.Auto && n.time + n.duration > t && (e.opts.mode === 'listen' || e.opts.otherHand === 'auto')) m.set(n.pitch, n.hand);
    }
    return m;
  }

  draw(ctx: CanvasRenderingContext2D, v: StageView) {
    const e = this.engine;
    const { naming, labels } = this.opts();
    const H = v.noteAreaHeight;
    const pps = H / (VISIBLE_SEC * e.opts.speed); // px per song-second
    const t = e.time;
    const top = t + H / pps;
    const c = v.colors;
    const yOf = (time: number) => H - (time - t) * pps;

    // Octave guides (C lines) for orientation.
    ctx.fillStyle = c.line;
    for (const k of v.keys) if (k.pitch % 12 === 0) ctx.fillRect(Math.round(k.x), 0, 1, H);

    // Loop region.
    if (e.opts.loop) {
      const y1 = yOf(e.loopEnd());
      const y0 = yOf(e.loopStart());
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(0, Math.max(0, y1), v.width, Math.min(H, y0) - Math.max(0, y1));
    }

    // Bar lines with numbers.
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    e.song.bars.forEach((b, i) => {
      if (b < t - 0.5 || b > top) return;
      const y = Math.round(yOf(b)) + 0.5;
      ctx.fillStyle = c.line;
      ctx.fillRect(0, y, v.width, 1);
      ctx.fillStyle = c.muted;
      ctx.fillText(String(i + 1), 6, y - 4);
    });

    // Pedal lane (right edge). When practising the pedal it is wider and
    // coloured by result: green = done right, red = missed. A notch between
    // two segments means "lift and press again".
    const checking = e.pedalChecked;
    const showLane = e.song.pedal.length > 0 && (checking || e.opts.pedalAuto || e.opts.mode === 'listen');
    const laneW = checking ? 14 : 10;
    const laneX = v.width - laneW - 4;
    if (showLane) {
      ctx.fillStyle = c.line;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(laneX + laneW / 2 - 0.5, 0, 1, H);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; showLane && i < e.song.pedal.length; i++) {
      const p = e.song.pedal[i];
      if (!p.down) continue;
      const end = e.song.pedal[i + 1]?.time ?? e.song.duration;
      if (end < t - 0.5 || p.time > top) continue;
      const y0 = yOf(p.time);
      // Leave a visible gap before the next press (re-pedalling).
      const y1 = Math.min(y0 - 2, yOf(end) + 4);
      const res = e.pedalResults[i];
      ctx.fillStyle = !checking ? c.right : res === 1 ? c.ok : res === 2 ? c.bad : c.right;
      ctx.globalAlpha = !checking ? 0.35 : res === 0 ? 0.75 : 0.55;
      rr(ctx, laneX, y1, laneW, y0 - y1, 4);
      ctx.fill();
      // Press mark at the start of each segment.
      ctx.globalAlpha = !checking ? 0.8 : 1;
      ctx.fillRect(laneX - 3, y0 - 2, laneW + 6, 3);
      ctx.globalAlpha = 1;
    }
    if (showLane) {
      ctx.save();
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = c.muted;
      ctx.fillText('Ped.', laneX - 6, H - (checking ? 14 : 4));
      ctx.restore();
    }
    if (checking) {
      // Live indicator: what the song wants vs what your foot does.
      const want = e.expectedPedal();
      const { pedalDown, pedalText } = this.opts();
      ctx.fillStyle = want === pedalDown ? c.ok : c.bad;
      ctx.globalAlpha = 0.9;
      rr(ctx, v.width - laneW - 6, H - 8, laneW + 4, 8, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      const next = e.nextPedalChange();
      if (next && next.inSec >= -0.05 && next.inSec < 0.7) {
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = c.right;
        ctx.fillText(next.down ? pedalText[0] : pedalText[1], v.width - laneW - 12, Math.max(16, yOf(e.time + next.inSec * e.opts.speed) - 4));
        ctx.textAlign = 'center';
      }
    }

    // Notes.
    const notes = e.song.notes;
    ctx.textAlign = 'center';
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.time > top) break;
      if (n.time + n.duration < t - 0.3) continue;
      const k = v.keyMap.get(n.pitch);
      if (!k) continue;
      const y0 = yOf(n.time);
      const y1 = yOf(n.time + n.duration);
      const h = Math.max(6, y0 - y1);
      const pad = k.black ? 1 : 2;
      const x = k.x + pad;
      const w = k.w - pad * 2;
      const active = e.isActive(n);
      const res = e.results[i];
      let color = n.hand === 'L' ? c.left : c.right;
      let alpha = 1;
      if (!active) alpha = e.opts.mode === 'listen' ? 0.85 : 0.22;
      else if (e.opts.dynamics) alpha = 0.35 + 0.65 * Math.min(1, n.velocity / 110);
      if (res === R.Hit || res === R.Late) alpha = 0.35;
      if (res === R.Missed) color = c.bad;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      rr(ctx, x, y0 - h, w, h, 5);
      ctx.fill();
      if (res === R.Hit) {
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = c.ok;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Labels sit at the bottom of the visible part of the bar (where the
      // note meets the keyboard), so they stay in view on long notes too.
      const yb = Math.min(y0, H);
      const vis = yb - Math.max(0, y0 - h);
      const showName = labels && w >= 13 && vis >= 16 && (alpha > 0.5 || (active && e.opts.dynamics && res === R.Pending));
      if (showName) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `600 ${Math.min(12, w * 0.5)}px system-ui, sans-serif`;
        ctx.fillText(noteName(n.pitch, naming, false), x + w / 2, yb - 5);
      }
      // Finger number just above the note name.
      const fy = yb - (showName ? 27 : 11);
      if (n.finger && w >= 13 && vis >= (showName ? 36 : 20) && alpha > 0.3) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(x + w / 2, fy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `700 11px system-ui, sans-serif`;
        ctx.fillText(String(n.finger), x + w / 2, fy + 4);
      }
    }

    // "Now" line glow.
    const g = ctx.createLinearGradient(0, H - 24, 0, H);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,0.07)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 24, v.width, 24);

    // Count-in / waiting hint.
    if (e.playing && t < e.loopStart()) {
      const secs = Math.ceil((e.loopStart() - t) / e.opts.speed);
      ctx.fillStyle = c.muted;
      ctx.font = '600 40px system-ui, sans-serif';
      ctx.fillText(String(secs), v.width / 2, H / 2);
    }
  }
}
