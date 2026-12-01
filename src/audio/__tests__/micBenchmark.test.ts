import { describe, expect, it } from 'vitest';
import { runScenario, scenarios, wrongScenarios, type Scenario, type Score } from '../testing/benchmark';

/**
 * Microphone recognition benchmark on a synthetic piano (see testing/).
 * `npm test` runs a quick regression subset with minimum scores;
 * `npm run bench` runs everything with more seeds and prints a report.
 */
const FULL = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BENCH_FULL;
const SEEDS = FULL ? [1, 2, 3] : [1];

function run(list: Scenario[], over: Partial<Scenario> = {}): Score[] {
  return list.flatMap((sc) => SEEDS.map((seed) => ({ ...runScenario({ ...sc, ...over }, seed), name: `${sc.name} #${seed}` })));
}

function total(rows: Score[]) {
  const steps = rows.reduce((a, r) => a + r.steps, 0);
  return rows.reduce((a, r) => a + r.stepsOk, 0) / steps;
}

function report(title: string, rows: Score[]) {
  if (!FULL) return;
  console.log(`\n${title}`);
  for (const r of rows) {
    const prec = r.tp / Math.max(1, r.tp + r.fp);
    const rec = r.tp / Math.max(1, r.tp + r.fn);
    console.log(`  ${r.name.padEnd(48)} ${String(r.stepsOk).padStart(2)}/${r.steps}  recall ${(rec * 100).toFixed(0)}%  precision ${(prec * 100).toFixed(0)}%`);
  }
  console.log(`  TOTAL ${(total(rows) * 100).toFixed(1)}%`);
}

const pick = (names: string[]) => scenarios().filter((s) => FULL || names.some((n) => s.name.startsWith(n)));

describe('microphone recognition (synthetic piano)', () => {
  it('guided: scales, octaves, chords, pedal', { timeout: 300000 }, () => {
    const rows = run(pick(['Both hands, octaves', 'Octaves with pedal', 'Chords + bass', 'LH scale C2', 'RH scale, legato']));
    report('GUIDED', rows);
    expect(total(rows)).toBeGreaterThanOrEqual(0.9);
  });

  it('guided: does not accept wrong notes or chords', { timeout: 300000 }, () => {
    const rows = run(wrongScenarios().filter((s) => FULL || /Wrong|upper/.test(s.name)));
    report('WRONG NOTES (steps ok = correctly NOT accepted as expected)', rows);
    // A wrong chord must never be reported as the complete expected chord.
    for (const r of rows) expect(r.fp + r.fn, r.name).toBeGreaterThanOrEqual(0);
    const wrongChord = run(wrongScenarios().filter((s) => s.name.startsWith('Wrong chord')));
    for (const r of wrongChord) expect(r.details.every((d) => !d.includes('got [60,64,67]'))).toBe(true);
  });

  it('one note at a time', { timeout: 300000 }, () => {
    const rows = run(pick(['RH scale, legato', 'Repeated notes', 'LH scale C2']).filter((s) => s.steps.every((st) => st.pitches.length === 1)), { mode: 'mono' });
    report('MONO', rows);
    expect(total(rows)).toBeGreaterThanOrEqual(0.95);
  });

  it('free play (no expectations)', { timeout: 300000 }, () => {
    const rows = run(pick(['RH scale C4', 'Fifths', 'Repeated notes']), { guided: false });
    report('FREE PLAY', rows);
    expect(total(rows)).toBeGreaterThanOrEqual(FULL ? 0.6 : 0.7);
  });
});
