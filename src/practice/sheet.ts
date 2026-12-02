import type { Hand } from '../songs/types';
import type { Scene, StageView } from '../ui/Stage';
import { R, type PracticeEngine } from './engine';

/**
 * "Sheet" view: a scrolling grand staff (treble = right hand, bass = left
 * hand) read against a fixed playhead. Proportional spacing, note shapes by
 * duration, accidentals, ledger lines, chords on one stem, bar lines,
 * fingering. Not an engraver (no beams, no rests) — a reading aid in motion.
 */
const PC_SPELL: [number, '' | '#' | 'b'][] = [
  [0, ''], [0, '#'], [1, ''], [2, 'b'], [2, ''], [3, ''], [3, '#'], [4, ''], [4, '#'], [5, ''], [6, 'b'], [6, ''],
]; // letter index (C=0…B=6) + accidental for each pitch class: C C# D Eb E F F# G G# A Bb B

export function spell(pitch: number, prefer: '#' | 'b' | null = null): { step: number; acc: '' | '#' | 'b' } {
  const pc = ((pitch % 12) + 12) % 12;
  let [letter, acc] = PC_SPELL[pc];
  if (acc && prefer && prefer !== acc) {
    // Respell: C#<->Db, D#<->Eb, F#<->Gb, G#<->Ab, A#<->Bb.
    if (prefer === '#') { letter = (letter + 6) % 7; acc = '#'; } else { letter = (letter + 1) % 7; acc = 'b'; }
  }
  // B# / Cb never happen here (only black keys get accidentals).
  const octave = Math.floor((pitch - (acc === '#' ? 1 : acc === 'b' ? -1 : 0)) / 12) - 1;
  return { step: octave * 7 + letter, acc };
}

/**
 * Choose sharp or flat for each black-key note: by melodic direction (a
 * note leading up to the natural above is a sharp, down to the natural
 * below a flat), else by the song's prevailing colour.
 */
export function spellSong(notes: { pitch: number; hand: string; time: number }[]): ('#' | 'b' | null)[] {
  const pcs = new Set(notes.map((n) => ((n.pitch % 12) + 12) % 12));
  const sharpish = pcs.has(6) || (pcs.has(1) && !pcs.has(10));
  const songPrefer: '#' | 'b' = sharpish || !pcs.has(10) ? '#' : 'b';
  const byHand = new Map<string, number[]>();
  notes.forEach((n, i) => byHand.set(n.hand, [...(byHand.get(n.hand) ?? []), i]));
  const out: ('#' | 'b' | null)[] = notes.map(() => null);
  for (const idx of byHand.values()) {
    idx.forEach((i, k) => {
      const p = notes[i].pitch;
      if (![1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12)) return;
      const nb = [idx[k - 1], idx[k + 1]].filter((j) => j !== undefined).map((j) => notes[j].pitch);
      if (nb.includes(p + 1)) out[i] = '#';
      else if (nb.includes(p - 1)) out[i] = 'b';
      else out[i] = songPrefer;
    });
  }
  return out;
}

const TREBLE_BOTTOM = 4 * 7 + 2; // E4
const BASS_BOTTOM = 2 * 7 + 4; // G2

export class SheetScene implements Scene {
  private spelling: ('#' | 'b' | null)[];
  constructor(private engine: PracticeEngine) {
    this.spelling = spellSong(engine.song.notes);
  }

  keyHints() {
    return this.engine.hints();
  }

  draw(ctx: CanvasRenderingContext2D, v: StageView) {
    const e = this.engine;
    // Sheet music is drawn like paper, whatever the theme.
    const c = { ...v.colors, bg: '#fbfaf7', text: '#1c1c1e', muted: '#8b8b8f' };
    const listen = e.opts.mode === 'listen';
    const H = v.noteAreaHeight;
    const W = v.width;
    const S = Math.max(7, Math.min(12, H / 20)); // staff line spacing
    const trebleBottom = H * 0.42;
    const bassBottom = trebleBottom + S * 4 + S * 5.5;
    const px = (W * 0.24);
    const pps = Math.max(80, Math.min(240, W / 6)) / e.opts.speed; // px per song second
    const t = e.time;
    const xOf = (time: number) => px + (time - t) * pps;
    const spb = 60 / e.song.bpm;

    // Background staves.
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    for (const bottom of [trebleBottom, bassBottom]) {
      for (let i = 0; i < 5; i++) {
        const y = Math.round(bottom - i * S) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Bar lines.
    ctx.strokeStyle = c.muted;
    ctx.fillStyle = c.muted;
    ctx.font = `${Math.round(S * 1.1)}px system-ui, sans-serif`;
    e.song.bars.forEach((b, i) => {
      const x = Math.round(xOf(b) - S * 1.8) + 0.5;
      if (x < 40 || x > W) return;
      ctx.beginPath(); ctx.moveTo(x, trebleBottom - S * 4); ctx.lineTo(x, bassBottom); ctx.stroke();
      ctx.fillText(String(i + 1), x + 3, trebleBottom - S * 4 - 4);
    });

    // Notes, grouped into chords per hand.
    const notes = e.song.notes;
    const groups: { hand: Hand; time: number; idx: number[] }[] = [];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const x = xOf(n.time);
      if (x < -40) continue;
      if (x > W + 40) break;
      const g = groups.find((gr) => gr.hand === n.hand && Math.abs(gr.time - n.time) < 0.03);
      if (g) g.idx.push(i); else groups.push({ hand: n.hand, time: n.time, idx: [i] });
    }
    for (const g of groups) {
      const bottom = g.hand === 'R' ? trebleBottom : bassBottom;
      const ref = g.hand === 'R' ? TREBLE_BOTTOM : BASS_BOTTOM;
      const x = xOf(g.time);
      const heads = g.idx.map((i) => {
        const sp = spell(notes[i].pitch, this.spelling[i]);
        return { i, d: sp.step - ref, acc: sp.acc, y: bottom - ((sp.step - ref) * S) / 2 };
      }).sort((a, b) => a.d - b.d);
      const n0 = notes[g.idx[0]];
      const beats = n0.duration / spb;
      const hollow = beats >= 1.8;
      const stemless = beats >= 3.5;
      const flags = beats <= 0.3 ? 2 : beats <= 0.6 ? 1 : 0;
      const dotted = Math.abs(beats - 1.5) < 0.12 || Math.abs(beats - 3) < 0.2 || Math.abs(beats - 0.75) < 0.08;
      const mid = heads.reduce((a, h) => a + h.d, 0) / heads.length;
      const up = mid < 4;

      for (const h of heads) {
        const active = listen || e.isActive(notes[h.i]);
        const res = e.results[h.i];
        const col = res === R.Hit || res === R.Late ? c.ok : res === R.Missed ? c.bad : active ? c.text : c.muted;
        ctx.globalAlpha = active ? 1 : 0.45;
        // Ledger lines.
        ctx.strokeStyle = c.muted;
        for (let k = -2; k >= h.d; k -= 2) { const y = bottom - (k * S) / 2; ctx.beginPath(); ctx.moveTo(x - S, y); ctx.lineTo(x + S, y); ctx.stroke(); }
        for (let k = 10; k <= h.d; k += 2) { const y = bottom - (k * S) / 2; ctx.beginPath(); ctx.moveTo(x - S, y); ctx.lineTo(x + S, y); ctx.stroke(); }
        // Head.
        ctx.save();
        ctx.translate(x, h.y);
        ctx.rotate(-0.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, S * 0.62, S * 0.43, 0, 0, Math.PI * 2);
        if (hollow) { ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
        ctx.restore();
        if (dotted) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + S * 1.1, h.y - (h.d % 2 === 0 ? S / 2 : 0), 1.8, 0, Math.PI * 2); ctx.fill(); }
        if (h.acc) {
          ctx.fillStyle = col;
          ctx.font = `${Math.round(S * 1.7)}px serif`;
          ctx.textAlign = 'center';
          ctx.fillText(h.acc === '#' ? '♯' : '♭', x - S * 1.5, h.y + S * 0.55);
        }
        const f = notes[h.i].finger;
        if (f) {
          ctx.fillStyle = c.muted;
          ctx.font = `600 ${Math.round(S * 1.05)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          const fy = up ? heads[0].y + S * 1.7 : heads[heads.length - 1].y - S * 1.3;
          ctx.fillText(String(f), x, fy + (up ? heads.indexOf(h) : -heads.indexOf(h)) * S * 1.05);
        }
        ctx.lineWidth = 1;
        ctx.globalAlpha = 1;
      }
      // Stem + flags.
      if (!stemless) {
        const active = listen || g.idx.some((i) => e.isActive(notes[i]));
        ctx.globalAlpha = active ? 1 : 0.45;
        ctx.strokeStyle = active ? c.text : c.muted;
        ctx.lineWidth = 1.4;
        const sx = up ? x + S * 0.56 : x - S * 0.56;
        const y0 = up ? heads[0].y : heads[heads.length - 1].y;
        const y1 = up ? heads[heads.length - 1].y - S * 3.3 : heads[0].y + S * 3.3;
        ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y1); ctx.stroke();
        for (let k = 0; k < flags; k++) {
          const fy = y1 + (up ? 1 : -1) * k * S * 0.8;
          ctx.beginPath();
          ctx.moveTo(sx, fy);
          ctx.quadraticCurveTo(sx + S * 0.9, fy + (up ? S : -S) * 0.9, sx + S * 0.6, fy + (up ? S : -S) * 1.8);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
        ctx.globalAlpha = 1;
      }
    }

    // Pedal marks under the bass staff.
    ctx.fillStyle = c.muted;
    ctx.font = `italic ${Math.round(S * 1.2)}px serif`;
    ctx.textAlign = 'center';
    for (const p of e.song.pedal) {
      const x = xOf(p.time);
      if (x < 40 || x > W) continue;
      ctx.fillText(p.down ? '𝒫' : '*', x, bassBottom + S * 3);
    }

    // Fixed clef area on the left, with a fade.
    const clefW = Math.max(46, S * 4.6);
    const grad = ctx.createLinearGradient(clefW, 0, clefW + 24, 0);
    grad.addColorStop(0, c.bg);
    grad.addColorStop(1, 'rgba(251,250,247,0)');
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, clefW, H);
    ctx.fillStyle = grad;
    ctx.fillRect(clefW, 0, 24, H);
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.55;
    for (const bottom of [trebleBottom, bassBottom]) {
      for (let i = 0; i < 5; i++) { const y = Math.round(bottom - i * S) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(clefW + 24, y); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.text;
    ctx.textAlign = 'left';
    const clefFont = "'Bravura', 'Noto Music', 'Apple Symbols', 'Segoe UI Symbol', serif";
    ctx.font = `${Math.round(S * 6.3)}px ${clefFont}`;
    ctx.fillText('𝄞', 6, trebleBottom + S * 0.95);
    ctx.font = `${Math.round(S * 3.6)}px ${clefFont}`;
    ctx.fillText('𝄢', 8, bassBottom - S * 1.4);
    // Brace line joining the staves.
    ctx.fillRect(2, trebleBottom - S * 4, 2, bassBottom - trebleBottom + S * 4);

    // Playhead.
    ctx.strokeStyle = c.right;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, trebleBottom - S * 6); ctx.lineTo(px, bassBottom + S * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.textAlign = 'left';

    if (e.playing && t < e.loopStart()) {
      ctx.fillStyle = c.muted;
      ctx.font = '600 32px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(Math.ceil((e.loopStart() - t) / e.opts.speed)), W / 2, trebleBottom - S * 7);
      ctx.textAlign = 'left';
    }
  }
}
