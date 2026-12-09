import { describe, expect, it } from 'vitest';
import { arrange, chooseTriad, harmonyOf, melodyLine, songToMidi } from '../arrange';
import { buildSong } from '../notation';
import { midiToSong, parseMidi, defaultImportOptions } from '../midiImport';

// C major bar, then G major bar; right hand plays chords with the melody on top.
const song = buildSong({
  id: 't', title: 't', level: 4, bpm: 60, time: [4, 4],
  R: ['C4+E4+G5/q E4+C5 G4+E5 C5+G5 | B4+D5/h D4+G4+B4/h'],
  L: ['C3+G3/w | G2+D3/w'],
});

describe('arranger', () => {
  it('takes the top line of the right hand', () => {
    expect(melodyLine(song).map((n) => n.pitch)).toEqual([79, 72, 76, 79, 74, 71]);
  });

  it('picks triads', () => {
    const w = new Array(12).fill(0);
    w[0] = 2; w[4] = 1; w[7] = 1;
    expect(chooseTriad(w, 0)).toEqual({ root: 0, iv: [0, 4, 7] });
    const a = new Array(12).fill(0);
    a[9] = 2; a[0] = 1; a[4] = 1;
    expect(chooseTriad(a, 9)?.root).toBe(9);
    expect(chooseTriad(a, 9)?.iv).toEqual([0, 3, 7]);
    expect(chooseTriad(new Array(12).fill(0), null)).toBeNull();
  });

  it('finds one chord per bar here', () => {
    const h = harmonyOf(song);
    expect(h.map((x) => x.root)).toEqual([0, 7]);
  });

  it('builds melody + bass and melody + chords', () => {
    const mb = arrange(song, 'melodyBass');
    expect(mb.notes.filter((n) => n.hand === 'L').map((n) => n.pitch % 12)).toEqual([0, 7]);
    const mc = arrange(song, 'melodyChords');
    const lh = mc.notes.filter((n) => n.hand === 'L');
    expect(lh).toHaveLength(6);
    expect(lh.slice(0, 3).map((n) => n.pitch % 12).sort((a, b) => a - b)).toEqual([0, 4, 7]);
    expect(Math.max(...lh.map((n) => n.pitch))).toBeLessThan(Math.min(...mc.notes.filter((n) => n.hand === 'R').map((n) => n.pitch)));
    expect(arrange(song, 'melody').notes.every((n) => n.hand === 'R')).toBe(true);
  });

  it('simplified keeps at most two notes per hand per chord', () => {
    const s = arrange(song, 'simplified');
    const byOnset = new Map<string, number>();
    for (const n of s.notes) { const k = `${n.hand}${n.time.toFixed(3)}`; byOnset.set(k, (byOnset.get(k) ?? 0) + 1); }
    expect(Math.max(...byOnset.values())).toBeLessThanOrEqual(2);
    expect(s.level).toBe(3);
  });

  it('round-trips through MIDI with hands and pedal', () => {
    const withPedal = { ...arrange(song, 'simplified'), pedal: [{ time: 0, down: true }, { time: 3.9, down: false }] };
    const back = midiToSong(parseMidi(songToMidi(withPedal, 'x').slice().buffer as ArrayBuffer), { id: 'x', title: 'x' }, defaultImportOptions());
    expect(back.notes.length).toBe(withPedal.notes.length);
    expect(back.notes.filter((n) => n.hand === 'L').length).toBe(withPedal.notes.filter((n) => n.hand === 'L').length);
    expect(back.pedal.length).toBe(2);
  });
});
