import { describe, expect, it, vi, beforeEach } from 'vitest';
import { coachTips } from '../coach';
import { defaultOptions, PracticeEngine, type Take, type TakeHit } from '../engine';
import { buildSong } from '../../songs/notation';

// 4 bars of quarters in both hands together.
const song = buildSong({
  id: 't', title: 't', level: 1, bpm: 60, time: [4, 4],
  R: ['C5/q D5 E5 F5 | G5 F5 E5 D5 | C5 D5 E5 F5 | G5/w'],
  L: ['C3/q D3 E3 F3 | G3 F3 E3 D3 | C3 D3 E3 F3 | G3/w'],
});
const empty = (): Take => ({ hits: [], wrong: [], waits: [] });
const hit = (i: number, offMs: number | null, extra: Partial<TakeHit> = {}): TakeHit => ({ i, at: song.notes[i].time, end: null, offMs, vel: null, ...extra });

describe('coach', () => {
  it('spots a late left hand and hands apart', () => {
    const take = empty();
    song.notes.forEach((n, i) => take.hits.push(hit(i, n.hand === 'L' ? 90 : 0)));
    const ids = coachTips(song, take, { mode: 'rhythm', hands: 'both' }, 10).map((t) => t.id);
    expect(ids).toContain('notTogether');
    expect(ids).toContain('handLate');
    const late = coachTips(song, take, { mode: 'rhythm', hands: 'both' }, 10).find((t) => t.id === 'handLate')!;
    expect(late.hand).toBe('L');
    expect(late.ms).toBe(90);
  });

  it('spots rushed bars', () => {
    const take = empty();
    song.notes.forEach((n, i) => take.hits.push(hit(i, n.time >= 4 && n.time < 8 ? -110 : 0)));
    const rush = coachTips(song, take, { mode: 'rhythm', hands: 'both' }, 10).find((t) => t.id === 'rush');
    expect(rush?.bars).toEqual([1]);
    expect(rush?.action).toEqual({ kind: 'loop', start: 1, end: 2 });
  });

  it('spots short notes and a loud left hand', () => {
    const take = empty();
    song.notes.forEach((n, i) => take.hits.push(hit(i, 0, { end: n.time + n.duration * 0.3, vel: n.hand === 'L' ? n.velocity + 25 : n.velocity })));
    const ids = coachTips(song, take, { mode: 'rhythm', hands: 'both' }, 10).map((t) => t.id);
    expect(ids).toContain('shortNotes');
    expect(ids).toContain('leftLoud');
  });

  it('finds hesitations and the hand that makes mistakes (wait mode)', () => {
    const take = empty();
    take.waits.push({ bar: 2, ms: 3000 }, { bar: 2, ms: 1500 }, { bar: 0, ms: 300 });
    for (let k = 0; k < 5; k++) take.wrong.push({ pitch: 49, bar: 1 }); // near the left hand
    const tips = coachTips(song, take, { mode: 'wait', hands: 'both' });
    expect(tips[0]).toMatchObject({ id: 'hesitate', bars: [2], action: { kind: 'loop', start: 2, end: 3 } });
    expect(tips[1]).toMatchObject({ id: 'handErrors', hand: 'L' });
  });

  it('says nothing about a clean run', () => {
    const take = empty();
    song.notes.forEach((_, i) => take.hits.push(hit(i, 5)));
    expect(coachTips(song, take, { mode: 'rhythm', hands: 'both' })).toEqual([]);
  });
});

describe('engine take', () => {
  let now = 0;
  beforeEach(() => { now = 0; vi.spyOn(performance, 'now').mockImplementation(() => now); });
  it('records hits, releases, waits and wrong notes', () => {
    const s = buildSong({ id: 's', title: 's', level: 1, bpm: 60, time: [4, 4], R: ['C4/h E4/h'], L: [] });
    let take: Take | null = null;
    const e = new PracticeEngine(s, { ...defaultOptions(), speed: 1, hands: 'R', leadIn: 0, flowMs: 0 }, { onFinish: (r) => { take = r.take; } });
    e.start();
    for (let k = 0; k < 100; k++) { now += 10; e.update(0.01); } // waits 1 s on C4
    e.noteOn(61, now, 0, 70);
    e.noteOff(61);
    e.noteOn(60, now, 0, 80);
    for (let k = 0; k < 190; k++) { now += 10; e.update(0.01); }
    e.noteOff(60);
    e.noteOn(64, now, 0, 90);
    for (let k = 0; k < 400; k++) { now += 10; e.update(0.01); }
    expect(take).not.toBeNull();
    const t = take as unknown as Take;
    expect(t.hits.map((h) => h.i)).toEqual([0, 1]);
    expect(t.hits[0].vel).toBe(80);
    expect(t.hits[0].end).toBeGreaterThan(0.5);
    expect(t.wrong).toEqual([{ pitch: 61, bar: 0 }]);
    expect(t.waits[0].ms).toBeGreaterThan(800);
  });
});
