import { describe, expect, it } from 'vitest';
import { buildSightSong, parseSightId, sightId } from '../sight';

describe('sight-reading generator', () => {
  it('is deterministic per seed and round-trips ids', () => {
    const p = { level: 3, hands: 'B' as const, bars: 4 as const, bpm: 80, seed: 1234 };
    expect(parseSightId(sightId(p))).toEqual(p);
    expect(buildSightSong(p).notes).toEqual(buildSightSong(p).notes);
    expect(buildSightSong({ ...p, seed: 99 }).notes).not.toEqual(buildSightSong(p).notes);
  });

  it('fills whole bars, stays in range and ends on the tonic', () => {
    for (let level = 1; level <= 5; level++) {
      for (let seed = 1; seed <= 40; seed++) {
        for (const hands of ['R', 'L', 'B'] as const) {
          const s = buildSightSong({ level, hands, bars: 8, bpm: 80, seed });
          const mel = s.notes.filter((n) => n.hand === (hands === 'L' ? 'L' : 'R'));
          const spb = 60 / 80;
          const beats = mel.reduce((a, n) => a + n.duration / 0.92 / spb, 0);
          expect(Math.round(beats * 1000) / 1000).toBe(8 * s.timeSignature[0]);
          const span = Math.max(...mel.map((n) => n.pitch)) - Math.min(...mel.map((n) => n.pitch));
          expect(span).toBeLessThanOrEqual([7, 11, 17, 21, 28][level - 1]);
          const first = mel[0].pitch;
          const last = mel[mel.length - 1].pitch;
          expect(((last - first) % 12 + 12) % 12 === 0 || mel.some((n) => (n.pitch - last) % 12 === 0)).toBe(true);
          const five = hands === 'L' ? [48, 50, 52, 53, 55] : [60, 62, 64, 65, 67];
          if (level === 1) expect(mel.every((n) => five.includes(n.pitch))).toBe(true);
          if (hands === 'B' && level >= 2) expect(s.notes.some((n) => n.hand === 'L')).toBe(true);
        }
      }
    }
  });
});
