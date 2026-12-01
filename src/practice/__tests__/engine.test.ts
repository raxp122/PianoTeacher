import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSong } from '../../songs/notation';
import { defaultOptions, PracticeEngine } from '../engine';

const song = buildSong({
  id: 't', title: 't', level: 1, bpm: 60, time: [4, 4],
  R: ['C4/q E4 G4+C5 r | C4/w'],
  L: ['C3/w | C3/w'],
});

let now = 0;
beforeEach(() => {
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

function run(e: PracticeEngine, seconds: number) {
  for (let t = 0; t < seconds; t += 0.01) { now += 10; e.update(0.01); }
}

describe('wait mode', () => {
  it('stops on the first note and waits', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    e.start();
    run(e, 3);
    expect(e.waiting).toBe(true);
    expect(e.time).toBe(0);
    expect([...e.hints().keys()]).toEqual([60]);
  });

  it('ignores wrong notes but counts them, advances on the right one', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    e.start();
    run(e, 2);
    e.noteOn(61, now);
    expect(e.waiting).toBe(true);
    e.noteOn(60, now);
    expect(e.waiting).toBe(false);
    run(e, 2);
    expect(e.time).toBe(1);
    expect(e.liveStats().wrong).toBe(1);
    expect(e.liveStats().hits).toBe(1);
  });

  it('requires chord notes together within tolerance', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', chordToleranceMs: 100 });
    e.start();
    run(e, 2); e.noteOn(60, now);
    run(e, 2); e.noteOn(64, now);
    run(e, 2);
    expect(e.time).toBe(2);
    e.noteOn(67, now);
    now += 500;
    e.noteOn(72, now); // too late after G: G must be replayed
    expect(e.waiting).toBe(true);
    now += 20;
    e.noteOn(67, now);
    expect(e.waiting).toBe(false);
  });

  it('accepts chords in any order when configured', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', chordMode: 'any' });
    e.start();
    run(e, 2); e.noteOn(60, now);
    run(e, 2); e.noteOn(64, now);
    run(e, 2);
    e.noteOn(67, now); now += 3000; e.noteOn(72, now);
    expect(e.waiting).toBe(false);
  });

  it('auto-plays the other hand', () => {
    const played: number[] = [];
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' }, { onAutoNote: (n) => played.push(n.pitch) });
    e.start();
    run(e, 2);
    e.noteOn(60, now);
    expect(played).toEqual([48]);
  });

  it('does not sound the other hand when muted', () => {
    const played: number[] = [];
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', otherHand: 'mute' }, { onAutoNote: (n) => played.push(n.pitch) });
    e.start();
    run(e, 2);
    expect(played).toEqual([]);
  });
});

describe('rhythm mode', () => {
  it('scores hits and misses and finishes', () => {
    const onFinish = vi.fn();
    const e = new PracticeEngine(song, { ...defaultOptions(), mode: 'rhythm', speed: 1, hands: 'L', leadIn: 0 }, { onFinish });
    e.start();
    e.noteOn(48, now); // on time for bar 1
    run(e, 9);
    expect(onFinish).toHaveBeenCalledOnce();
    const s = onFinish.mock.calls[0][0];
    expect(s.hits).toBe(1);
    expect(s.missed).toBe(1);
    expect(s.errorsByBar[1]).toBe(1);
  });

  it('stops on error when asked', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), mode: 'rhythm', speed: 1, hands: 'L', leadIn: 0, stopOnError: true });
    e.start();
    run(e, 1);
    expect(e.waiting).toBe(true);
    e.noteOn(48, now);
    expect(e.waiting).toBe(false);
  });
});

describe('loop and adaptive tempo', () => {
  it('loops a bar and speeds up after a clean run', () => {
    const onLoop = vi.fn();
    const e = new PracticeEngine(
      song,
      { ...defaultOptions(), speed: 0.5, hands: 'L', autoTempo: true, loop: { start: 1, end: 2 }, leadIn: 0 },
      { onLoop },
    );
    e.start();
    expect(e.time).toBe(4);
    run(e, 0.1);
    e.noteOn(48, now);
    run(e, 10);
    expect(onLoop).toHaveBeenCalled();
    expect(onLoop.mock.calls[0][0].accuracy).toBe(1);
    expect(e.opts.speed).toBeCloseTo(0.55);
  });
});

describe('wait mode flow', () => {
  it('keeps scrolling when the note arrives slightly late (no stutter)', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, flowMs: 350 });
    e.start();
    e.noteOn(60, now);
    run(e, 1.2); // past the E4 at t=1 by 0.2 s, within the flow window
    expect(e.waiting).toBe(false);
    expect(e.time).toBeGreaterThan(1.1);
    e.noteOn(64, now); // late but within flow
    run(e, 0.3);
    expect(e.waiting).toBe(false);
    expect(e.time).toBeGreaterThan(1.4);
  });

  it('stops and glides back to the note when it never comes', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, flowMs: 350 });
    e.start();
    e.noteOn(60, now);
    run(e, 1.36);
    expect(e.waiting).toBe(true);
    expect(e.time).toBeGreaterThan(1.2);
    run(e, 1);
    expect(e.time).toBe(1);
    e.noteOn(64, now);
    expect(e.waiting).toBe(false);
  });

  it('replays the accompaniment after gliding back', () => {
    const played: number[] = [];
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, flowMs: 350 }, { onAutoNote: (n) => played.push(n.pitch) });
    e.start();
    e.noteOn(60, now);
    run(e, 3); // reaches the chord at t=2 then stops; bar-2 C3 at t=4 not yet
    expect(e.time).toBe(1);
    expect(played).toEqual([48]);
  });
});
