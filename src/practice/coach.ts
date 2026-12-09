import type { Hand, Song } from '../songs/types';
import type { Take } from './engine';

/**
 * The coach: specific advice from what you played, beyond the score.
 * Pure rules over the run's take (timing per hand, held notes, waits, errors).
 */
export type TipAction =
  | { kind: 'loop'; start: number; end: number }
  | { kind: 'hand'; hand: Hand }
  | { kind: 'slower' };

export interface Tip {
  id: 'hesitate' | 'handErrors' | 'notTogether' | 'handLate' | 'handEarly' | 'rush' | 'drag' | 'shortNotes' | 'leftLoud' | 'uneven';
  hand?: Hand;
  ms?: number;
  /** 0-based bars concerned. */
  bars?: number[];
  action?: TipAction;
}

export interface CoachContext {
  mode: 'wait' | 'rhythm' | 'listen';
  hands: 'both' | Hand;
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const round10 = (x: number) => Math.round(x / 10) * 10;

function barOf(song: Song, t: number): number {
  let b = 0;
  while (b + 1 < song.bars.length && song.bars[b + 1] <= t + 1e-6) b++;
  return b;
}

/** Consecutive bars as a loop (at most 2 bars). */
const loopOf = (bars: number[]): TipAction => ({ kind: 'loop', start: bars[0], end: bars.includes(bars[0] + 1) ? bars[0] + 2 : bars[0] + 1 });

export function coachTips(song: Song, take: Take, ctx: CoachContext, max = 3): Tip[] {
  const tips: Tip[] = [];
  if (ctx.mode === 'listen') return tips;
  const both = ctx.hands === 'both' && song.notes.some((n) => n.hand === 'L') && song.notes.some((n) => n.hand === 'R');

  // Where the song had to wait for you the longest (wait mode).
  if (ctx.mode === 'wait' && take.waits.length) {
    const per = new Map<number, number>();
    for (const w of take.waits) if (w.ms > 1200) per.set(w.bar, (per.get(w.bar) ?? 0) + w.ms);
    const bars = [...per.entries()].filter(([, ms]) => ms > 2500).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([b]) => b);
    if (bars.length) { const sorted = [...bars].sort((a, b) => a - b); tips.push({ id: 'hesitate', bars: sorted, action: loopOf([bars[0]]) }); }
  }

  // Mistakes mostly from one hand: practise it alone.
  if (both && take.wrong.length >= 4) {
    const count: Record<Hand, number> = { L: 0, R: 0 };
    for (const w of take.wrong) {
      const s = song.bars[w.bar] ?? 0;
      const e = song.bars[w.bar + 1] ?? song.duration;
      let best: { d: number; hand: Hand } | null = null;
      for (const n of song.notes) {
        if (n.time < s - 1e-6 || n.time >= e) continue;
        const d = Math.abs(n.pitch - w.pitch);
        if (!best || d < best.d) best = { d, hand: n.hand };
      }
      if (best) count[best.hand]++;
    }
    const total = count.L + count.R;
    const hand: Hand = count.L >= count.R ? 'L' : 'R';
    if (total >= 4 && count[hand] / total >= 0.7) tips.push({ id: 'handErrors', hand, action: { kind: 'hand', hand } });
  }

  const timed = take.hits.filter((h) => h.offMs !== null);
  if (ctx.mode === 'rhythm' && timed.length >= 6) {
    // Hands starting chords apart.
    if (both) {
      const byTime = new Map<string, { L: number[]; R: number[] }>();
      for (const h of timed) {
        const n = song.notes[h.i];
        const k = n.time.toFixed(2);
        const g = byTime.get(k) ?? { L: [], R: [] };
        g[n.hand].push(h.offMs!);
        byTime.set(k, g);
      }
      const gaps = [...byTime.values()].filter((g) => g.L.length && g.R.length).map((g) => Math.abs(mean(g.L) - mean(g.R)));
      if (gaps.length >= 4 && mean(gaps) > 45) tips.push({ id: 'notTogether', ms: round10(mean(gaps)), action: { kind: 'slower' } });
    }
    // A hand constantly late / early.
    for (const hand of ['L', 'R'] as Hand[]) {
      const offs = timed.filter((h) => song.notes[h.i].hand === hand).map((h) => h.offMs!);
      if (offs.length < 6) continue;
      const m = mean(offs);
      if (m > 45) tips.push({ id: 'handLate', hand, ms: round10(m) });
      else if (m < -45) tips.push({ id: 'handEarly', hand, ms: round10(-m) });
    }
    // Bars where you rush or drag.
    const perBar = new Map<number, number[]>();
    for (const h of timed) { const b = barOf(song, song.notes[h.i].time); perBar.set(b, [...(perBar.get(b) ?? []), h.offMs!]); }
    const overall = mean(timed.map((h) => h.offMs!));
    const rush = [...perBar.entries()].filter(([, o]) => o.length >= 3 && mean(o) - overall < -60).map(([b]) => b).sort((a, b) => a - b);
    const drag = [...perBar.entries()].filter(([, o]) => o.length >= 3 && mean(o) - overall > 60).map(([b]) => b).sort((a, b) => a - b);
    if (rush.length) tips.push({ id: 'rush', bars: rush.slice(0, 3), action: loopOf(rush) });
    if (drag.length) tips.push({ id: 'drag', bars: drag.slice(0, 3), action: loopOf(drag) });
    // Uneven timing overall.
    const centered = (['L', 'R'] as Hand[]).flatMap((hand) => {
      const o = timed.filter((h) => song.notes[h.i].hand === hand).map((h) => h.offMs!);
      if (!o.length) return [];
      const m = mean(o);
      return o.map((x) => x - m);
    });
    const sd = Math.sqrt(mean(centered.map((x) => x * x)));
    if (sd > 55) tips.push({ id: 'uneven', ms: round10(sd), action: { kind: 'slower' } });
    // Notes let go too early (no legato) on long notes.
    const ratios = take.hits
      .filter((h) => h.end !== null && song.notes[h.i].duration >= 0.3)
      .map((h) => (h.end! - h.at) / song.notes[h.i].duration);
    if (ratios.length >= 6 && median(ratios) < 0.55) tips.push({ id: 'shortNotes' });
  }

  // Left hand covering the melody.
  if (both) {
    const diff = (hand: Hand) => {
      const v = take.hits.filter((h) => h.vel !== null && song.notes[h.i].hand === hand).map((h) => h.vel! - song.notes[h.i].velocity);
      return v.length >= 5 ? mean(v) : null;
    };
    const l = diff('L');
    const r = diff('R');
    if (l !== null && r !== null && l - r > 14) tips.push({ id: 'leftLoud', hand: 'L' });
  }

  const order: Tip['id'][] = ['hesitate', 'handErrors', 'notTogether', 'handLate', 'handEarly', 'rush', 'drag', 'shortNotes', 'leftLoud', 'uneven'];
  return tips.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).slice(0, max);
}
