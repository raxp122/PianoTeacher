import { describe, expect, it } from 'vitest';
import type { Song, SongNote } from '../types';
import { fitHands } from '../handFit';

const n = (pitch: number, time: number, hand: 'L' | 'R', duration = 1): SongNote => ({ pitch, time, duration, velocity: 80, hand, track: 0 });
const song = (notes: SongNote[], pedal: Song['pedal'] = []): Song => ({
  id: 's', title: 's', level: 1, source: 'import', notes, pedal, bars: [0, 4, 8], duration: 12, bpm: 60, timeSignature: [4, 4],
});

describe('fitHands', () => {
  it('gives the low notes of a too-wide RH chord to the free left hand', () => {
    // bass on beat 1, then RH plays A3 C4 F4 A4 G5 (22 semitones) on beat 2
    const s = song([n(45, 0, 'L', 3), n(57, 1, 'R'), n(60, 1, 'R'), n(65, 1, 'R'), n(69, 1, 'R'), n(79, 1, 'R')], [{ time: 0, down: true }]);
    const r = fitHands(s, { L: 14, R: 14 });
    expect(r.tooWide).toEqual([]);
    const right = r.song.notes.filter((x) => x.hand === 'R').map((x) => x.pitch);
    expect(Math.max(...right) - Math.min(...right)).toBeLessThanOrEqual(14);
    expect(r.song.notes.find((x) => x.pitch === 57)!.hand).toBe('L');
    expect(r.song.notes.find((x) => x.pitch === 79)!.hand).toBe('R');
  });

  it('leaves songs that fit untouched', () => {
    const s = song([n(48, 0, 'L'), n(60, 0, 'R'), n(64, 0, 'R'), n(67, 0, 'R')]);
    const r = fitHands(s, { L: 12, R: 12 });
    expect(r.moved).toBe(0);
    expect(r.song).toBe(s);
  });

  it('reports chords that do not fit when the other hand is busy', () => {
    const s = song([n(36, 0, 'L'), n(43, 0, 'L'), n(48, 0, 'L'), n(60, 0, 'R'), n(79, 0, 'R')]);
    const r = fitHands(s, { L: 12, R: 12 });
    expect(r.tooWide).toEqual([0]);
  });

  it('counts held notes only without the pedal', () => {
    const notes = [n(79, 0, 'R', 4), n(59, 1, 'R'), n(64, 1, 'R'), n(67, 1, 'R'), n(36, 3, 'L')];
    expect(fitHands(song(notes, [{ time: 0, down: true }]), { L: 12, R: 12 }).moved).toBe(0);
    const r = fitHands(song(notes), { L: 12, R: 12 });
    expect(r.moved).toBeGreaterThan(0);
    expect(r.tooWide).toEqual([]);
  });
});
