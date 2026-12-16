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
    e.noteOff(61);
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
    // C3 sounded on time, and again together with your late C4.
    expect(played).toEqual([48, 48]);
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

import { computeBeats } from '../engine';
import { builtinSongs } from '../../songs/library';

describe('metronome', () => {
  it('builds a beat grid', () => {
    const beats = computeBeats(song).filter((b) => b.level < 2);
    expect(beats.slice(0, 5).map((b) => [b.time, b.level])).toEqual([[0, 0], [1, 1], [2, 1], [3, 1], [4, 0]]);
  });
  it('handles a pickup bar (Für Elise)', () => {
    const fe = builtinSongs().find((s) => s.id === 'fur-elise')!;
    const beats = computeBeats(fe).filter((b) => b.level < 2);
    expect(beats[0].level).toBe(1); // pickup is not a downbeat
    expect(beats[1].time).toBeCloseTo(fe.bars[1]);
    expect(beats[1].level).toBe(0);
  });
  it('clicks a bar of count-in then the beats', () => {
    const ticks: number[] = [];
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'L', mode: 'rhythm', metronome: 'beat', countIn: true },
      { onBeat: (b) => ticks.push(b.level) });
    e.start();
    expect(e.time).toBe(-4);
    run(e, 6);
    expect(ticks).toEqual([0, 1, 1, 1, 0, 1, 1]);
  });
});

describe('pedal', () => {
  const ped = buildSong({ id: 'p', title: 'p', level: 1, bpm: 60, time: [4, 4], pedal: 'bar', R: ['C4/w | C4/w'], L: ['C3/w | C3/w'] });

  it('in Wait mode the auto pedal follows the note at once, even when played early', () => {
    const got: [boolean, number][] = [];
    const e = new PracticeEngine(ped, { ...defaultOptions(), mode: 'wait', speed: 1, hands: 'R', leadIn: 0 }, { onAutoPedal: (d) => got.push([d, Math.round(e.time * 100) / 100]) });
    e.start();
    run(e, 0.5);
    e.noteOn(60, now); // bar 1
    run(e, 3.7);       // just before bar 2 (t = 4)
    got.length = 0;
    e.noteOn(60, now); // bar 2's C played early
    // up (end of bar 1) and down (bar 2) are sent immediately, not when the song reaches bar 2
    expect(got.map((g) => g[0])).toEqual([false, true]);
    expect(got[1][1]).toBeLessThan(4);
  });

  it('presses the pedal for you in Auto, never when Off', () => {
    const auto: boolean[] = [];
    const a = new PracticeEngine(ped, { ...defaultOptions(), mode: 'rhythm', speed: 1, leadIn: 0 }, { onAutoPedal: (d) => auto.push(d) });
    a.start(); run(a, 5);
    expect(auto.length).toBeGreaterThan(1);
    const off: boolean[] = [];
    const o = new PracticeEngine(ped, { ...defaultOptions(), mode: 'rhythm', speed: 1, leadIn: 0, pedalAuto: false }, { onAutoPedal: (d) => off.push(d) });
    o.start(); run(o, 5);
    expect(off).toEqual([]);
  });

  it('scores pedal changes', () => {
    const onPedal = vi.fn();
    const e = new PracticeEngine(ped, { ...defaultOptions(), mode: 'rhythm', speed: 1, leadIn: 0, pedalCheck: true }, { onPedal });
    e.start();
    run(e, 0.1); e.pedal(true);      // mark at 0.08: ok
    run(e, 3.9); e.pedal(false);     // mark at 3.97: ok
    run(e, 0.2);                     // mark at 4.08 (down): missed
    run(e, 4);
    const s = e.liveStats();
    expect(e.pedalResults[0]).toBe(1);
    expect(e.pedalResults[1]).toBe(1);
    expect(e.pedalResults[2]).toBe(2);
    expect(s.pedal!.ok).toBe(2);
    expect(onPedal).toHaveBeenCalledWith(true);
  });

  it('does the pedal for you when not practising it', () => {
    const auto: boolean[] = [];
    const e = new PracticeEngine(ped, { ...defaultOptions(), mode: 'listen', speed: 1, leadIn: 0 }, { onAutoPedal: (d) => auto.push(d) });
    e.start();
    run(e, 5);
    expect(auto).toEqual([false, true, false, true]);
  });
});

describe('dynamics', () => {
  it('reports how hard you played', () => {
    const diffs: number[] = [];
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', dynamics: true }, { onDynamics: (d) => diffs.push(d) });
    e.start();
    run(e, 2);
    e.noteOn(60, now, 0, 120);
    expect(diffs).toEqual([40]);
    expect(e.liveStats().dynamics).toBe(0);
  });
});

describe('start by playing', () => {
  it('starts on the first note without count-in and counts it', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    expect(e.startOnNote(62, now)).toBe(false); // not the first note
    expect(e.playing).toBe(false);
    expect(e.startOnNote(60, now)).toBe(true);
    expect(e.playing).toBe(true);
    expect(e.time).toBe(0);
    expect(e.liveStats().hits).toBe(1);
    run(e, 1.5);
    expect(e.time).toBeCloseTo(1, 0); // reaches E4 and waits there
  });

  it('resumes from a paused position on the next note', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    e.startOnNote(60, now);
    run(e, 1.2);
    e.noteOn(64, now);
    e.pause();
    expect(e.startOnNote(60, now)).toBe(false);
    expect(e.startOnNote(67, now)).toBe(true);
  });

  it('does nothing in listen mode or while playing', () => {
    const l = new PracticeEngine(song, { ...defaultOptions(), mode: 'listen', hands: 'R' });
    expect(l.startOnNote(60, now)).toBe(false);
    const e = new PracticeEngine(song, { ...defaultOptions(), hands: 'R' });
    e.start();
    expect(e.startOnNote(60, now)).toBe(false);
  });
});

describe('chords with extra keys (wait mode)', () => {
  const toChord = () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    e.start();
    run(e, 1.6); e.noteOn(60, now); e.noteOff(60);
    run(e, 1); e.noteOn(64, now); e.noteOff(64);
    run(e, 1.5); // waiting on G4+C5
    return e;
  };

  it('rejects the chord while a wrong key is held, accepts it clean', () => {
    const e = toChord();
    const rejected = vi.fn();
    e.events.onChordRejected = rejected;
    expect(e.waiting).toBe(true);
    e.noteOn(66, now); e.noteOn(67, now); e.noteOn(72, now);
    expect(rejected).toHaveBeenCalled();
    expect(e.waiting).toBe(true);
    e.noteOff(66); e.noteOff(67); e.noteOff(72);
    now += 300;
    e.noteOn(67, now); e.noteOn(72, now);
    expect(e.waiting).toBe(false);
  });

  it('takes the chord back when a wrong key comes right after it', () => {
    const e = toChord();
    const hits = e.liveStats().hits;
    e.noteOn(67, now); e.noteOn(72, now);
    expect(e.waiting).toBe(false);
    now += 30;
    e.noteOn(74, now);
    expect(e.liveStats().hits).toBe(hits);
    expect([...e.hints().keys()].sort()).toEqual([67, 72]);
  });

  it('a wrong key long after the chord is just an error', () => {
    const e = toChord();
    e.noteOn(67, now); e.noteOn(72, now);
    const hits = e.liveStats().hits;
    now += 400;
    e.noteOn(74, now);
    expect(e.liveStats().hits).toBe(hits);
    expect(e.liveStats().wrong).toBe(1);
  });
});

describe('auto hand timing', () => {
  // R: C4 at 0, E4 at 1; L: C3 at 0 and quarters G2..: auto notes between the user's notes
  const s2 = buildSong({
    id: 't2', title: 't2', level: 1, bpm: 60, time: [4, 4],
    R: ['C4/h E4/h'],
    L: ['C3/q D3 E3 F3'],
  });

  it('schedules auto notes ahead with a delay', () => {
    const delays: number[] = [];
    const e = new PracticeEngine(s2, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0 }, { onAutoNote: (_n, _s, d) => delays.push(d) });
    e.start();
    e.noteOn(60, now);
    run(e, 0.95);
    expect(delays.length).toBeGreaterThanOrEqual(2);
    expect(delays.some((d) => d > 0)).toBe(true);
  });

  it('keeps the accompaniment going until the song really stops', () => {
    const played: number[] = [];
    const e = new PracticeEngine(s2, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, flowMs: 350 }, { onAutoNote: (n) => played.push(n.pitch) });
    e.start();
    e.noteOn(60, now);
    run(e, 2.5); // user never plays E4 at t=2
    expect(played).toContain(52); // E3 at t=2 sounded anyway
    expect(played).not.toContain(53); // F3 at t=3 waits: the song stopped at 2.35
  });

  it('an early press does not flush intermediate auto notes at once', () => {
    const played: number[] = [];
    const e = new PracticeEngine(s2, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0 }, { onAutoNote: (n) => played.push(n.pitch) });
    e.start();
    e.noteOn(60, now);
    run(e, 1.5);
    e.noteOff(60);
    e.noteOn(64, now); // early by 0.5 beats
    expect(played).not.toContain(53);
  });
});

describe('auto hand in dense passages (wait mode)', () => {
  // Right hand (yours): quarters; left hand (app): sixteenths, at 120 bpm.
  const dense = buildSong({
    id: 'd', title: 'd', level: 1, bpm: 120, time: [4, 4],
    R: ['C5/q D5 E5 F5 | G5 F5 E5 D5'],
    L: ['C3/s D3 E3 F3 G3 F3 E3 D3 C3 D3 E3 F3 G3 F3 E3 D3 | C3/s D3 E3 F3 G3 F3 E3 D3 C3 D3 E3 F3 G3 F3 E3 D3'],
  });
  const userNotes = dense.notes.filter((n) => n.hand === 'R');

  /** Play your part `offsetSec` from the score; return when each app note will sound (s). */
  function play(offsetSec: number, opts: Partial<ReturnType<typeof defaultOptions>> = {}) {
    const sounds: { t: number; songT: number }[] = [];
    const e = new PracticeEngine(dense, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, metronome: 'off', ...opts }, {
      onAutoNote: (n, _s, d) => sounds.push({ t: now / 1000 + d, songT: n.time }),
    });
    e.start();
    const t0 = now;
    let k = 0;
    for (let step = 0; step < 500 && !e.finished; step++) {
      while (k < userNotes.length && now - t0 >= (userNotes[k].time + offsetSec) * 1000) {
        e.noteOn(userNotes[k].pitch, now);
        e.noteOff(userNotes[k].pitch);
        k++;
      }
      now += 10;
      e.update(0.01);
    }
    return { sounds, t0: t0 / 1000 };
  }

  for (const [name, off] of [['on time', 0], ['slightly early', -0.08], ['early', -0.25], ['slightly late', 0.12], ['late', 0.28]] as const) {
    it(`plays the app's notes in time when you are ${name}`, () => {
      const { sounds, t0 } = play(off);
      expect(sounds).toHaveLength(32);
      for (const x of sounds) expect(Math.abs(x.t - t0 - x.songT)).toBeLessThan(0.03);
    });
  }

  it('stops when your note is really missing and plays what belongs to it when you come back', () => {
    const sounds: { t: number; songT: number }[] = [];
    const e = new PracticeEngine(dense, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, metronome: 'off', flowMs: 300 }, {
      onAutoNote: (n, _s, d) => sounds.push({ t: now / 1000 + d, songT: n.time }),
    });
    e.start();
    e.noteOn(72, now); e.noteOff(72);
    for (let i = 0; i < 150; i++) { now += 10; e.update(0.01); } // D5 at 0.5 never comes for 1.5 s
    expect(e.waiting).toBe(true);
    const before = sounds.length;
    expect(Math.max(...sounds.map((x) => x.songT))).toBeLessThanOrEqual(0.8 + 1e-6); // nothing past the stop
    const tAccept = now / 1000;
    e.noteOn(74, now); e.noteOff(74);
    // The app's note at 0.5 sounds again together with yours, the rest follows in time.
    const again = sounds.slice(before);
    expect(again[0].songT).toBeCloseTo(0.5, 5);
    expect(again[0].t).toBeCloseTo(tAccept, 2);
    for (let i = 0; i < 60; i++) { now += 10; e.update(0.01); }
    const after = sounds.slice(before).filter((x) => x.songT > 0.5 && x.songT < 1);
    expect(after.map((x) => x.songT)).toEqual([0.625, 0.75, 0.875]);
    after.forEach((x) => expect(Math.abs(x.t - tAccept - (x.songT - 0.5))).toBeLessThan(0.03));
  });
});

describe('app in the middle helpers', () => {
  it('easy targets are the notes of the step being waited for', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    expect(e.easyTargets()).toEqual([60]);
    e.start();
    run(e, 2);
    expect(e.easyTargets()).toEqual([60]);
    e.noteOn(60, now); e.noteOff(60);
    run(e, 1.5);
    expect(e.easyTargets()).toEqual([64]);
    run(e, 1.5); e.noteOn(64, now); e.noteOff(64); run(e, 1.5);
    expect(e.easyTargets().sort()).toEqual([67, 72]);
  });

  it('easy targets in rhythm mode follow the nearest pending step', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R', mode: 'rhythm', leadIn: 0, countIn: false });
    e.start();
    run(e, 0.05);
    expect(e.easyTargets()).toEqual([60]);
  });

  it('guard lets only expected notes sound', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), speed: 1, hands: 'R' });
    expect(e.guardAllows(60)).toBe(true);
    expect(e.guardAllows(61)).toBe(false);
    e.start();
    run(e, 2);
    expect(e.guardAllows(60)).toBe(true);
    expect(e.guardAllows(62)).toBe(false);
    e.noteOn(60, now);
    run(e, 0.2);
    expect(e.guardAllows(60)).toBe(true); // re-striking the note just played
  });

  it('listen mode plays nothing in easy and blocks nothing in guard', () => {
    const e = new PracticeEngine(song, { ...defaultOptions(), mode: 'listen' });
    expect(e.easyTargets()).toEqual([]);
    expect(e.guardAllows(61)).toBe(true);
  });
});
