import { describe, expect, it } from 'vitest';
import { estimateLatency } from '../latency';

const clicks = Array.from({ length: 12 }, (_, i) => 1000 + i * 600);

describe('estimateLatency', () => {
  it('finds a constant delay', () => {
    const r = estimateLatency(clicks, clicks.map((c) => c + 45), 600)!;
    expect(r).toEqual({ ms: 45, spreadMs: 0, count: 12 });
  });
  it('is robust to an outlier and ignores doubled taps', () => {
    const taps = clicks.map((c, i) => c + 30 + (i % 2 ? 6 : -6));
    taps[3] += 220; // way off
    taps.push(clicks[5] + 31); // double tap on the same click
    const r = estimateLatency(clicks, taps, 600)!;
    expect(r.ms).toBeGreaterThanOrEqual(24);
    expect(r.ms).toBeLessThanOrEqual(36);
    expect(r.count).toBe(12); // outlier still matched, double tap dropped
  });
  it('handles early players (negative offset)', () => {
    expect(estimateLatency(clicks, clicks.map((c) => c - 20), 600)!.ms).toBe(-20);
  });
  it('needs enough taps', () => {
    expect(estimateLatency(clicks, [1000, 1600, 2200], 600)).toBeNull();
  });
});
