import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { defaultImportOptions, midiToSong, parseMidi } from '../midiImport';

function makeMidi(twoTracks: boolean): ArrayBuffer {
  const m = new Midi();
  m.header.setTempo(120);
  m.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] });
  const a = m.addTrack();
  a.name = 'Piano';
  const b = twoTracks ? m.addTrack() : a;
  for (let i = 0; i < 6; i++) {
    a.addNote({ midi: 72 + i, time: i * 0.5, duration: 0.5 });
    b.addNote({ midi: 40 + (i % 3), time: i * 0.5, duration: 0.5 });
  }
  a.addCC({ number: 64, value: 1, time: 0 });
  a.addCC({ number: 64, value: 0, time: 1.4 });
  return m.toArray().buffer as ArrayBuffer;
}

describe('midi import', () => {
  it('assigns hands by track register', () => {
    const song = midiToSong(parseMidi(makeMidi(true)), { id: 'x', title: 'x' }, defaultImportOptions());
    expect(song.notes.filter((n) => n.pitch >= 72).every((n) => n.hand === 'R')).toBe(true);
    expect(song.notes.filter((n) => n.pitch < 50).every((n) => n.hand === 'L')).toBe(true);
    expect(song.pedal.map((p) => p.down)).toEqual([true, false]);
    // 3/4 at 120 bpm = 1.5 s per bar
    expect(song.bars[1]).toBeCloseTo(1.5);
  });

  it('splits a single piano track', () => {
    const song = midiToSong(parseMidi(makeMidi(false)), { id: 'x', title: 'x' }, defaultImportOptions());
    expect(song.notes.filter((n) => n.pitch >= 72).every((n) => n.hand === 'R')).toBe(true);
    expect(song.notes.filter((n) => n.pitch < 50).every((n) => n.hand === 'L')).toBe(true);
  });

  it('supports a fixed split point', () => {
    const song = midiToSong(parseMidi(makeMidi(false)), { id: 'x', title: 'x' }, { ...defaultImportOptions(), handMode: 'split', splitPitch: 74 });
    expect(song.notes.find((n) => n.pitch === 73)!.hand).toBe('L');
    expect(song.notes.find((n) => n.pitch === 74)!.hand).toBe('R');
  });
});
