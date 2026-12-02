import { describe, expect, it } from 'vitest';
import { fingerHand } from '../../practice/fingering';
import { buildTechSong, parseTechId, techId, techPitches, techTitle } from '../technique';

describe('technique generator', () => {
  it('builds scales up and down', () => {
    expect(techPitches({ type: 'major', root: 0, octaves: 1, sub: 1, bpm: 80 }, 60)).toEqual([60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60]);
    const am = techPitches({ type: 'harmonic-minor', root: 9, octaves: 1, sub: 1, bpm: 80 }, 57);
    expect(am).toContain(68); // G#
    const mel = techPitches({ type: 'melodic-minor', root: 9, octaves: 1, sub: 1, bpm: 80 }, 57);
    expect(mel.slice(0, 8)).toEqual([57, 59, 60, 62, 64, 66, 68, 69]); // up: F# G#
    expect(mel.slice(8)).toEqual([67, 65, 64, 62, 60, 59, 57]); // down: natural
    expect(techPitches({ type: 'arp-major', root: 0, octaves: 2, sub: 1, bpm: 80 }, 60)).toEqual([60, 64, 67, 72, 76, 79, 84, 79, 76, 72, 67, 64, 60]);
  });

  it('round-trips ids and builds a playable song in whole bars', () => {
    const p = { type: 'major' as const, root: 2, octaves: 2 as const, sub: 2 as const, bpm: 90 };
    expect(parseTechId(techId(p))).toEqual(p);
    const s = buildTechSong(p);
    expect(s.notes.filter((n) => n.hand === 'R')).toHaveLength(29);
    expect(s.notes.filter((n) => n.hand === 'L')[0].pitch).toBe(50); // D3
    expect(s.duration / (60 / 90 * 4)).toBe(s.bars.length); // whole bars
    expect(techTitle(p, 'it')).toBe('Scala di Re maggiore · 2 ottave');
  });

  it('fingering follows the key (F major right hand: 1234 1234)', () => {
    const up = techPitches({ type: 'major', root: 5, octaves: 1, sub: 1, bpm: 80 }, 65).slice(0, 8);
    expect(fingerHand(up.map((p, i) => ({ pitch: p, time: i })), 'R')).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
  });
});
