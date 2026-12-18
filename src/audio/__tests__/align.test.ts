import { describe, expect, it } from 'vitest';
import { alignSongToRecording, audioTimeAt, type RecordingFeatures } from '../align';
import type { AudioAnalysis } from '../analyze';
import type { Song, SongNote } from '../../songs/types';

// G | Em | Am | D, eight times, one bar each, at 96 bpm in the score.
const PROG = [[7, 'maj'], [4, 'min'], [9, 'min'], [2, 'maj']] as const;
const BARS = 32;

function score(bpm: number): Song {
  const p = 60 / bpm;
  const notes: SongNote[] = [];
  for (let b = 0; b < BARS; b++) {
    const [root, q] = PROG[b % 4];
    const tones = [root, (root + (q === 'min' ? 3 : 4)) % 12, (root + 7) % 12];
    for (let k = 0; k < 4; k++) {
      notes.push({ pitch: 36 + root, time: (b * 4 + k) * p, duration: p * 0.9, velocity: 70, hand: 'L', track: 0 });
      notes.push({ pitch: 60 + tones[k % 3], time: (b * 4 + k) * p, duration: p * 0.9, velocity: 70, hand: 'R', track: 0 });
    }
  }
  return { id: 't', title: 't', level: 0, source: 'import', notes, pedal: [], bars: [], duration: BARS * 4 * p, bpm, timeSignature: [4, 4] };
}

/** A recording of the same piece: an intro of `introBeats`, then the progression at `bpm`. */
function recording(bpm: number, start: number, introBeats: number, double = false): AudioAnalysis {
  const p = 60 / bpm;
  const n = (BARS * 4 + introBeats + 8);
  const beats = Array.from({ length: double ? n * 2 : n }, (_, i) => start + i * (double ? p / 2 : p) + (i % 3 === 0 ? 0.01 : -0.01));
  const chords: AudioAnalysis['chords'] = [{ time: 0, end: start + introBeats * p, root: 0, quality: 'N' }];
  for (let b = 0; b < BARS; b++) {
    const [root, quality] = PROG[b % 4];
    const t0 = start + (introBeats + b * 4) * p;
    chords.push({ time: t0, end: t0 + 4 * p, root, quality });
  }
  return { duration: start + n * p, bpm, beats, beatsPerBar: 4, downbeat: 0, key: { root: 7, minor: false }, chords };
}

/** What the recording sounds like: a click on every beat (and noise between), chord chroma. */
function onsets(rec: AudioAnalysis, double = false): RecordingFeatures {
  const rate = 43;
  const env = new Float64Array(Math.ceil(rec.duration * rate) + 10);
  let seed = 1;
  for (let i = 0; i < env.length; i++) { seed = (seed * 16807) % 2147483647; env[i] = (seed / 2147483647) * 0.5; }
  // Onset frames peak about 80 ms before the note is heard, as in a real envelope.
  // Played eighths are softer than the beats.
  rec.beats.forEach((b, i) => { env[Math.max(0, Math.round((b - 0.08) * rate))] += double && i % 2 ? 1.5 : 3; });
  const times: number[] = [], treble: Float64Array[] = [], bass: Float64Array[] = [];
  for (let t = 0; t < rec.duration; t += 0.093) {
    const c = rec.chords.find((x) => x.time <= t && t < x.end);
    const tr = new Float64Array(12), bs = new Float64Array(12);
    if (c && c.quality !== 'N') {
      for (const pc of [c.root, (c.root + (c.quality === 'min' ? 3 : 4)) % 12, (c.root + 7) % 12]) tr[pc] = 1;
      bs[c.root] = 1;
    }
    times.push(t); treble.push(tr); bass.push(bs);
  }
  return { env, rate, chroma: { times, treble, bass, energy: times.map(() => 1) } };
}

describe('alignSongToRecording', () => {
  it('finds where the score starts and the real tempo', () => {
    const m = (() => { const r = recording(95.7, 0.16, 0); return alignSongToRecording(score(96), r, onsets(r)); })();
    expect(audioTimeAt(m, 0)).toBeCloseTo(0.16, 1);
    expect(audioTimeAt(m, 100 * 60 / 96)).toBeCloseTo(0.16 + 100 * 60 / 95.7, 1);
    expect(m.rate).toBeCloseTo(96 / 95.7, 2);
  });

  it('skips an intro the score leaves out', () => {
    const m = (() => { const r = recording(96, 0.4, 8); return alignSongToRecording(score(96), r, onsets(r)); })();
    expect(audioTimeAt(m, 0)).toBeCloseTo(0.4 + 8 * 60 / 96, 1);
    expect(m.rate).toBeCloseTo(1, 2);
  });

  it('follows a band that speeds up and slows down', () => {
    const song = score(96);
    const rec = recording(96, 0.2, 0);
    // Tempo wobbles ±4% over the song.
    let t = 0.2;
    rec.beats = rec.beats.map((_, i) => { const v = t; t += (60 / 96) * (1 + 0.04 * Math.sin(i / 20)); return v; });
    const scale = (x: number) => { const k = Math.floor(x / (60 / 96)); return rec.beats[k] + (rec.beats[k + 1] - rec.beats[k]) * (x / (60 / 96) - k); };
    rec.chords = rec.chords.map((c) => ({ ...c, time: c.time === 0 ? 0 : scale(c.time - 0.2), end: scale(c.end - 0.2) }));
    const m = alignSongToRecording(song, rec, onsets(rec));
    for (const k of [0, 30, 60, 90, 120]) expect(Math.abs(audioTimeAt(m, k * 60 / 96) - rec.beats[k])).toBeLessThan(0.05);
  });

  it('copes with a beat tracker counting twice as fast', () => {
    const m = (() => { const r = recording(90, 0.3, 4, true); return alignSongToRecording(score(90), r, onsets(r, true)); })();
    expect(audioTimeAt(m, 0)).toBeCloseTo(0.3 + 4 * 60 / 90, 1);
    expect(audioTimeAt(m, 64 * 60 / 90)).toBeCloseTo(0.3 + 68 * 60 / 90, 1);
    expect(m.rate).toBeCloseTo(1, 2);
  });
});
