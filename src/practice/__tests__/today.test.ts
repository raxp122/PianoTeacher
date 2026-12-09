import { describe, expect, it } from 'vitest';
import { planToday } from '../today';
import { estimateKey } from '../../songs/key';
import { builtinSongs } from '../../songs/library';

const review = [1, 2, 3, 4, 5].map((n) => ({ cardId: `c${n}`, songId: 's', label: `b${n}` }));

describe("today's practice", () => {
  it('fits the chosen time', () => {
    for (const minutes of [10, 20, 30]) {
      const p = planToday({ minutes, warmupId: 'tech:x', review, song: { id: 's', label: 'S' }, pathStepId: null });
      expect(p[0].kind).toBe('warmup');
      expect(p.reduce((a, x) => a + x.minutes, 0)).toBe(minutes);
      expect(p.some((x) => x.kind === 'song')).toBe(true);
    }
    const short = planToday({ minutes: 10, warmupId: 'tech:x', review, song: null, pathStepId: 'l3' });
    expect(short.map((x) => x.kind)).toEqual(['warmup', 'review', 'path']);
    const long = planToday({ minutes: 30, warmupId: 'tech:x', review: [], song: null, pathStepId: null });
    expect(long.map((x) => x.kind)).toEqual(['warmup', 'sight', 'ear']);
    expect(long.reduce((a, x) => a + x.minutes, 0)).toBe(30);
  });

  it('finds the key of songs', () => {
    const ode = builtinSongs().find((s) => s.id === 'ode-to-joy')!;
    expect(estimateKey(ode)).toEqual({ root: 0, minor: false });
    const am = { notes: [57, 60, 64, 57, 59, 60, 62, 64, 56, 57, 69, 64].map((pitch) => ({ pitch, duration: 1 })) };
    expect(estimateKey(am as never)).toEqual({ root: 9, minor: true });
  });
});
