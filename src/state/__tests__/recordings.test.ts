import { describe, expect, it } from 'vitest';
import { parseMidi, midiToSong, defaultImportOptions } from '../../songs/midiImport';
import { recordingToMidi, type Recording } from '../recordings';

describe('recordings', () => {
  it('exports a valid MIDI with notes and pedal', () => {
    const rec: Recording = {
      id: 'r', name: 'test', createdAt: 0, durationMs: 2000,
      events: [
        { t: 0, type: 'on', pitch: 60, velocity: 100 },
        { t: 0, type: 'on', pitch: 48, velocity: 70 },
        { t: 100, type: 'pedal', down: true },
        { t: 500, type: 'off', pitch: 60 },
        { t: 600, type: 'on', pitch: 64, velocity: 90 },
        { t: 1000, type: 'off', pitch: 64 },
        { t: 1500, type: 'off', pitch: 48 },
        { t: 1600, type: 'pedal', down: false },
      ],
    };
    const bytes = recordingToMidi(rec);
    const song = midiToSong(parseMidi(bytes.buffer as ArrayBuffer), { id: 'x', title: 'x' }, defaultImportOptions());
    expect(song.notes.map((n) => [n.pitch, +n.time.toFixed(2), +n.duration.toFixed(2)])).toEqual([[48, 0, 1.5], [60, 0, 0.5], [64, 0.6, 0.4]]);
    expect(song.pedal.map((p) => p.down)).toEqual([true, false]);
  });
});
