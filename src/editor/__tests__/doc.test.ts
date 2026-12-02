import { describe, expect, it } from 'vitest';
import { defaultImportOptions, midiToSong, parseMidi } from '../../songs/midiImport';
import { builtinSongs } from '../../songs/library';
import { docFromSong, docLengthBeats, docToMidi, emptyDoc, History, newId, noteAt, snap } from '../doc';

describe('editor document', () => {
  it('round-trips through MIDI keeping hands, timing and tempo', () => {
    const d = emptyDoc('Test');
    d.bpm = 120;
    d.timeSig = [3, 4];
    d.notes = [
      { id: newId(), pitch: 60, start: 0, dur: 1, vel: 90, hand: 'R' },
      { id: newId(), pitch: 64, start: 1, dur: 0.5, vel: 90, hand: 'R' },
      { id: newId(), pitch: 48, start: 0, dur: 3, vel: 70, hand: 'L' },
    ];
    const bytes = docToMidi(d);
    const song = midiToSong(parseMidi(bytes.slice().buffer as ArrayBuffer), { id: 'x', title: 'x' }, defaultImportOptions());
    expect(song.bpm).toBe(120);
    expect(song.timeSignature).toEqual([3, 4]);
    expect(song.notes.map((n) => [n.pitch, n.hand, +n.time.toFixed(2), +n.duration.toFixed(2)])).toEqual([
      [48, 'L', 0, 1.5], [60, 'R', 0, 0.5], [64, 'R', 0.5, 0.25],
    ]);
    const back = docFromSong(song);
    expect(back.notes.find((n) => n.pitch === 64)!.start).toBeCloseTo(1);
  });

  it('opens built-in songs', () => {
    const d = docFromSong(builtinSongs().find((s) => s.id === 'ode-to-joy')!);
    expect(d.notes.length).toBeGreaterThan(20);
    expect(d.notes[0].start).toBe(0);
    expect(docLengthBeats(d)).toBeGreaterThanOrEqual(32);
  });

  it('snaps, hit-tests and undoes', () => {
    expect(snap(1.13, 0.25)).toBe(1.25);
    const d = emptyDoc('x');
    const h = new History();
    h.push(d);
    const d2 = { ...d, notes: [{ id: 1, pitch: 60, start: 2, dur: 1, vel: 80, hand: 'R' as const }] };
    expect(noteAt(d2, 2.5, 60)?.id).toBe(1);
    expect(noteAt(d2, 3, 60)).toBeUndefined();
    const undone = h.undo(d2)!;
    expect(undone.notes).toHaveLength(0);
    expect(h.redo(undone)!.notes).toHaveLength(1);
  });
});
