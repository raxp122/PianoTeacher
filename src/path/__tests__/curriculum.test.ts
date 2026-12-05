import { describe, expect, it } from 'vitest';
import { builtinSongs } from '../../songs/library';
import { parseTechId } from '../../songs/technique';
import { allSteps, satisfies } from '../curriculum';
import { emitDone } from '../events';
import { nextLesson, pathProgress } from '../progress';

describe('guided path', () => {
  it('only references existing songs and has unique ids', () => {
    const ids = new Set(builtinSongs().map((s) => s.id));
    const steps = allSteps();
    for (const s of steps) if (s.kind === 'song') expect(ids.has(s.songId) || !!parseTechId(s.songId), s.songId).toBe(true);
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
  });

  it('matches completed activities to steps (harder settings count)', () => {
    const step = allSteps().find((s) => s.id === 'l4c')!; // twinkle both rhythm 75%
    const base = { kind: 'song' as const, songId: 'twinkle', hands: 'both' as const, mode: 'rhythm' as const, speed: 0.8, accuracy: 0.8, pedal: null };
    expect(satisfies(step, base)).toBe(true);
    expect(satisfies(step, { ...base, mode: 'wait' })).toBe(false);
    expect(satisfies(step, { ...base, accuracy: 0.6 })).toBe(false);
    expect(satisfies(step, { ...base, hands: 'R' })).toBe(false);
    const rd = allSteps().find((s) => s.id === 'l2a')!; // treble, any octave
    expect(satisfies(rd, { kind: 'reading', clefMode: 'treble', ledger: 1, accidentals: false, anyOctave: false, accuracy: 0.9 })).toBe(true);
    const ped = allSteps().find((s) => s.id === 'l10a')!;
    expect(satisfies(ped, { kind: 'song', songId: 'ex-legato-pedal', hands: 'both', mode: 'wait', speed: 0.8, accuracy: 0.9, pedal: null })).toBe(false);
    expect(satisfies(ped, { kind: 'song', songId: 'ex-legato-pedal', hands: 'both', mode: 'wait', speed: 0.8, accuracy: 0.9, pedal: 0.8 })).toBe(true);
  });

  it('matches the newer exercise kinds', () => {
    const st = (id: string) => allSteps().find((s) => s.id === id)!;
    expect(satisfies(st('l16b'), { kind: 'keys', all: true, minor: true, accuracy: 0.8 })).toBe(true);
    expect(satisfies(st('l16b'), { kind: 'keys', all: true, minor: false, accuracy: 0.9 })).toBe(false);
    expect(satisfies(st('l17b'), { kind: 'rhythm', level: 3, accuracy: 0.9 })).toBe(true);
    expect(satisfies(st('l17b'), { kind: 'rhythm', level: 1, accuracy: 1 })).toBe(false);
    expect(satisfies(st('l18c'), { kind: 'sight', level: 2, hands: 'B', mode: 'rhythm', accuracy: 0.8 })).toBe(true);
    expect(satisfies(st('l18c'), { kind: 'sight', level: 2, hands: 'R', mode: 'wait', accuracy: 0.9 })).toBe(false);
  });

  it('counts repetitions, unlocks steps in order and moves to the next lesson', () => {
    expect(nextLesson(pathProgress.get().done)?.id).toBe('l1');
    const run = (hands: 'R' | 'L' | 'both', accuracy = 0.9) =>
      emitDone({ kind: 'song', songId: 'ex-five-finger-c', hands, mode: 'wait', speed: 0.8, accuracy, pedal: null });
    // Left hand first: locked until the right hand step is done.
    run('L');
    expect(pathProgress.get().count.l1b).toBeUndefined();
    run('R', 0.5); // below the goal: doesn't count
    expect(pathProgress.get().count.l1a).toBeUndefined();
    run('R'); run('R');
    expect(pathProgress.get().done.l1a).toBeUndefined();
    run('R');
    expect(pathProgress.get().done.l1a).toBeDefined();
    run('L'); run('L'); run('L');
    expect(Object.keys(pathProgress.get().done)).toEqual(['l1a', 'l1b']);
    expect(nextLesson(pathProgress.get().done)?.id).toBe('l1t');
  });
});
