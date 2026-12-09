import { describe, expect, it } from 'vitest';
import { estimateDifficulty } from '../difficulty';
import { builtinSongs } from '../library';
import { buildSong } from '../notation';

const get = (id: string) => builtinSongs().find((s) => s.id === id)!;

describe('difficulty estimate', () => {
  it('orders beginner pieces below classical ones', () => {
    const easy = estimateDifficulty(get('ex-hands-turns'));
    const twinkle = estimateDifficulty(get('twinkle'));
    const elise = estimateDifficulty(get('fur-elise'));
    expect(easy.level).toBe(1);
    expect(twinkle.level).toBeGreaterThanOrEqual(2);
    expect(elise.level).toBeGreaterThan(twinkle.level);
    expect(elise.score).toBeGreaterThan(twinkle.score);
  });

  it('points at the hard bar', () => {
    const s = buildSong({
      id: 't', title: 't', level: 1, bpm: 80, time: [4, 4],
      R: ['C4/q D4 E4 F4 | G4/w | C4+E4+G4+C5/e D4+F4+A4+D5 E4+G4+B4+E5 F4+A4+C5+F5 G4+B4+D5+G5 A4+C5+E5+A5 B4+D5+F5+B5 C5+E5+G5+C6 | C4/w'],
      L: ['C3/w | C3/w | C3/w | C3/w'],
    });
    const d = estimateDifficulty(s);
    expect(d.hardest[0]).toBe(2);
    expect(d.bars).toHaveLength(4);
  });
});
