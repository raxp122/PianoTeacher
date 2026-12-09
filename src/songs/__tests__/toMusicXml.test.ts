// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../musicxml';
import { keyFifths, songToMusicXml, spell, splitLength, splitSpan } from '../toMusicXml';
import type { Song, SongNote } from '../types';

const n = (pitch: number, time: number, duration: number, hand: 'L' | 'R' = 'R'): SongNote =>
  ({ pitch, time, duration, velocity: 80, hand, track: 0 });

function song(notes: SongNote[], bars = 2, ts: [number, number] = [4, 4]): Song {
  // 120 bpm: a quarter is 0.5 s, a 4/4 bar 2 s.
  const barLen = ts[0] * (4 / ts[1]) * 0.5;
  return {
    id: 's', title: 'Prova & co', level: 1, source: 'import', notes, pedal: [],
    bars: Array.from({ length: bars }, (_, i) => i * barLen), duration: bars * barLen, bpm: 120, timeSignature: ts,
  };
}

describe('songToMusicXml', () => {
  it('spells keys and notes', () => {
    expect(keyFifths(0, false)).toBe(0);
    expect(keyFifths(9, true)).toBe(0); // A minor
    expect(keyFifths(7, false)).toBe(1);
    expect(keyFifths(5, false)).toBe(-1);
    expect(keyFifths(2, true)).toBe(-1); // D minor
    expect(spell(61, 2)).toEqual({ step: 'C', alter: 1, octave: 4 });
    expect(spell(61, -3)).toEqual({ step: 'D', alter: -1, octave: 4 });
  });

  it('splits lengths into notatable values', () => {
    expect(splitLength(16).map((v) => v[1])).toEqual(['whole']);
    expect(splitLength(6)).toEqual([[6, 'quarter', true]]);
    expect(splitLength(5).map((v) => v[0])).toEqual([4, 1]);
    // Off-beat starts stop at the next beat first; on-beat ones may run long.
    expect(splitSpan(2, 8, 4).map((v) => v[0])).toEqual([2, 4]);
    expect(splitSpan(4, 16, 4).map((v) => v[0])).toEqual([12]);
    expect(splitSpan(1, 3, 4).map((v) => v[0])).toEqual([2]);
  });

  it('round-trips notes, hands, chords and ties through the MusicXML reader', () => {
    const notes = [
      n(60, 0, 0.5), n(64, 0.5, 0.5), n(67, 1, 1.5), // last one crosses into bar 2 (tie)
      n(48, 0, 1, 'L'), n(52, 0, 1, 'L'), // chord
      n(55, 2.5, 0.25, 'L'),
    ];
    const xml = songToMusicXml(song(notes));
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('Prova &amp; co');
    const back = parseMusicXml(xml, 'x', 'x');
    // The reader plays notes slightly detached, so compare lengths loosely.
    const sig = (s: SongNote[]) => s.map((m) => `${m.pitch}${m.hand}@${m.time.toFixed(3)}+${(Math.round(m.duration * 4) / 4).toFixed(3)}`).sort();
    expect(sig(back.notes)).toEqual(sig(notes));
    expect(back.bars.length).toBe(2);
    expect(back.timeSignature).toEqual([4, 4]);
  });

  it('fills every bar of both staves exactly', () => {
    const xml = songToMusicXml(song([n(62, 0.25, 0.3), n(50, 1.1, 2.2, 'L')], 3, [3, 4]));
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const measures = Array.from(doc.querySelectorAll('measure'));
    expect(measures.length).toBe(3);
    for (const m of measures) {
      for (const staff of ['1', '2']) {
        const total = Array.from(m.querySelectorAll('note'))
          .filter((x) => x.querySelector('staff')?.textContent === staff && !x.querySelector('chord'))
          .reduce((a, x) => a + Number(x.querySelector('duration')!.textContent), 0);
        expect(total).toBe(12); // 3/4 at 4 divisions per quarter
      }
    }
  });
});
