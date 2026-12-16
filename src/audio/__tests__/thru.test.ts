import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inputBus } from '../../input/bus';
import { midi } from '../../input/midi';
import { thru } from '../thru';

let sent: number[][] = [];
beforeEach(() => {
  sent = [];
  vi.spyOn(midi, 'hasOutput', 'get').mockReturnValue(true);
  vi.spyOn(midi, 'sendNow').mockImplementation((d) => { sent.push(d); });
});
afterEach(() => { thru.disable(); thru.setRoute(null); vi.restoreAllMocks(); });

const on = (p: number, v = 90) => inputBus.emit({ type: 'noteon', pitch: p, velocity: v, source: 'midi', time: 0 });
const off = (p: number) => inputBus.emit({ type: 'noteoff', pitch: p, source: 'midi', time: 0 });

describe('thru (app in the middle)', () => {
  it('turns Local Control off and back on', () => {
    thru.enable();
    expect(sent[0]).toEqual([0xb0, 122, 0]);
    expect(thru.active).toBe(true);
    thru.disable();
    expect(sent.at(-1)).toEqual([0xb0, 122, 127]);
    expect(thru.active).toBe(false);
  });

  it('echoes keys and the pedal unchanged with no route', () => {
    thru.enable(); sent = [];
    on(60); off(60);
    inputBus.emit({ type: 'pedal', down: true, value: 127, source: 'midi', time: 0 });
    expect(sent).toEqual([[0x90, 60, 90], [0x80, 60, 0], [0xb0, 64, 127]]);
  });

  it('ignores non-MIDI sources', () => {
    thru.enable(); sent = [];
    inputBus.emit({ type: 'noteon', pitch: 60, velocity: 90, source: 'keyboard', time: 0 });
    expect(sent).toEqual([]);
  });

  it('silences a key routed to nothing', () => {
    thru.enable(); thru.setRoute(() => []); sent = [];
    on(61); off(61);
    expect(sent).toEqual([]);
  });

  it('releases the notes a key was turned into, even if the route changed', () => {
    thru.enable(); thru.setRoute(() => [64, 67]); sent = [];
    on(50, 70);
    expect(thru.soundedFor(50)).toEqual([64, 67]);
    thru.setRoute(null);
    off(50);
    expect(sent).toEqual([[0x90, 64, 70], [0x90, 67, 70], [0x80, 64, 0], [0x80, 67, 0]]);
  });

  it('keeps a note sounding while another key still holds it', () => {
    thru.enable(); thru.setRoute(() => [64]); sent = [];
    on(50); on(51); off(50);
    expect(sent.filter((d) => d[0] === 0x80)).toEqual([]);
    off(51);
    expect(sent.at(-1)).toEqual([0x80, 64, 0]);
  });

  it('runs before other listeners', () => {
    const order: string[] = [];
    const un = inputBus.subscribe(() => order.push('player'));
    thru.enable(); thru.setRoute(() => { order.push('route'); return [60]; });
    on(60); off(60);
    un();
    expect(order.slice(0, 2)).toEqual(['route', 'player']);
  });

  it('releases held notes on disable', () => {
    thru.enable(); sent = [];
    on(60);
    thru.disable();
    expect(sent).toContainEqual([0x80, 60, 0]);
    expect(sent).toContainEqual([0xb0, 64, 0]);
  });
});
