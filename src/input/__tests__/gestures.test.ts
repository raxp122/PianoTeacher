import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TapCounter } from '../gestures';

describe('TapCounter', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reports double and triple taps once the taps stop', () => {
    const got: [number, number][] = [];
    const c = new TapCounter((p, n) => got.push([p, n]), 300);
    c.tap(60, 0); c.tap(60, 200);
    vi.advanceTimersByTime(299);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(got).toEqual([[60, 2]]);
    c.tap(62, 1000); c.tap(62, 1100); c.tap(62, 1250);
    vi.advanceTimersByTime(300);
    expect(got[1]).toEqual([62, 3]);
  });

  it('restarts the count on a different key or a long gap', () => {
    const got: number[] = [];
    const c = new TapCounter((_, n) => got.push(n), 300);
    c.tap(60, 0); c.tap(64, 100);
    vi.advanceTimersByTime(300);
    expect(got).toEqual([1]);
  });
});
