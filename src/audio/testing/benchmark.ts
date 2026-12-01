import { MicAnalyzer, type NoteEvent } from '../micAnalyzer';
import { renderPiano, rng, type FakeNote, type RenderOpts } from './fakePiano';

export interface Step {
  t: number;
  pitches: number[];
  /** What is actually played (defaults to pitches). */
  played?: number[];
  dur?: number;
}

export interface Scenario {
  name: string;
  steps: Step[];
  render?: RenderOpts;
  /** Max random delay between notes of the same step (hand asynchrony), seconds. */
  async?: number;
  guided?: boolean;
  mode?: 'mono' | 'poly';
}

export interface Score {
  name: string;
  steps: number;
  stepsOk: number;
  tp: number;
  fn: number;
  fp: number;
  details: string[];
}

export function runScenario(sc: Scenario, seed = 7): Score {
  const sr = 48000;
  const r = rng(seed);
  const notes: FakeNote[] = [];
  const lead = 1.5; // silence for calibration
  for (const st of sc.steps) {
    for (const p of st.played ?? st.pitches) {
      notes.push({ pitch: p, start: lead + st.t + (sc.async ? r() * sc.async : 0), dur: st.dur ?? 0.45, vel: 60 + r() * 40 });
    }
  }
  const audio = renderPiano(notes, { sampleRate: sr, seed, ...sc.render });
  // Prepend silence (noise only) for calibration is already there via `lead`.
  const an = new MicAnalyzer({
    sampleRate: sr,
    mode: sc.mode ?? 'poly',
    sensitivity: 1,
    expected: sc.guided === false ? undefined : () => {
      const now = an.total / sr - lead;
      let cur: Step | undefined;
      for (const st of sc.steps) if (st.t <= now - 0.02) cur = st;
      return cur ? cur.pitches : [];
    },
  });
  an.calibrate(1.2);
  const events: NoteEvent[] = [];
  for (let i = 0; i < audio.length; i += 512) events.push(...an.push(audio.subarray(i, i + 512)));
  const ons = events.filter((e) => e.type === 'on').map((e) => ({ ...e, t: e.sample / sr - lead }));
  const score: Score = { name: sc.name, steps: sc.steps.length, stepsOk: 0, tp: 0, fn: 0, fp: 0, details: [] };
  sc.steps.forEach((st, i) => {
    const next = sc.steps[i + 1]?.t ?? Infinity;
    const got = new Set(ons.filter((e) => e.t >= st.t - 0.03 && e.t < Math.min(next - 0.03, st.t + 0.4)).map((e) => e.pitch));
    const want = new Set(st.played ?? st.pitches);
    let ok = true;
    for (const p of want) { if (got.has(p)) score.tp++; else { score.fn++; ok = false; } }
    for (const p of got) if (!want.has(p)) { score.fp++; ok = false; }
    if (ok) score.stepsOk++;
    else score.details.push(`t=${st.t.toFixed(2)} want [${[...want]}] got [${[...got]}]`);
  });
  return score;
}

// ---- Scenario library -------------------------------------------------------

const C_MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
const scale = (root: number) => [...C_MAJOR, ...C_MAJOR.slice(0, -1).reverse()].map((x) => root + x);

export function scenarios(): Scenario[] {
  const s = (pitchesPerStep: number[][], gap: number, extra: Partial<Scenario> & { name: string }): Scenario => ({
    steps: pitchesPerStep.map((pitches, i) => ({ t: i * gap, pitches, dur: gap * 0.95 })),
    ...extra,
  });
  const triads = [[60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67], [57, 60, 64], [57, 62, 65], [59, 62, 65, 67], [60, 64, 67]];
  const roots = [48, 53, 43, 48, 45, 50, 43, 48];
  return [
    s(scale(60).map((p) => [p]), 0.45, { name: 'RH scale C4' }),
    s(scale(48).map((p) => [p]), 0.45, { name: 'LH scale C3' }),
    s(scale(36).map((p) => [p]), 0.5, { name: 'LH scale C2 (bass)' }),
    s(scale(48).map((p) => [p, p + 12]), 0.5, { name: 'Both hands, octaves', async: 0.04 }),
    s(scale(48).map((p) => [p, p + 12]), 0.9, { name: 'Both hands, octaves, slow', async: 0.04 }),
    s(scale(48).map((p) => [p, p + 12]), 0.5, { name: 'Octaves, sloppy hands (80ms)', async: 0.08 }),
    s(scale(48).map((p) => [p, p + 12]), 0.5, { name: 'Octaves with pedal', async: 0.03, render: { pedal: true } }),
    s(scale(60).map((p) => [p]), 0.35, { name: 'RH scale, legato + pedal', render: { pedal: true } }),
    s(triads.map((t, i) => [roots[i], ...t]), 0.9, { name: 'Chords + bass', async: 0.04 }),
    s([64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62].map((p) => [p]), 0.4, { name: 'Repeated notes (Ode to Joy)' }),
    s([[48, 55], [50, 57], [52, 59], [53, 60], [55, 62]], 0.6, { name: 'Fifths' }),
    s([[60, 72], [62, 74], [64, 76], [72, 84]], 0.6, { name: 'High octaves', async: 0.03 }),
    s([[36, 48], [41, 53], [43, 55], [36, 48]], 0.8, { name: 'Low octaves', async: 0.03 }),
    s([[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62], [48, 55, 60, 64, 67]], 1.0, { name: 'Wide 5-note voicings', async: 0.05 }),
    s(scale(60).map((p) => [p]), 0.45, { name: 'Loud room noise', render: { noise: 0.004 } }),
  ];
}

/** Cases where the player plays something else than expected. */
export function wrongScenarios(): Scenario[] {
  // Each must be detected as NOT the expected notes.
  return [
    {
      name: 'Wrong single notes',
      steps: [60, 62, 64, 65, 67].map((p, i) => ({ t: i * 0.6, pitches: [p], played: [p + 1], dur: 0.5 })),
    },
    {
      name: 'Only lower octave played',
      steps: Array.from({ length: 24 }, (_, i) => 36 + i * 1.5 | 0).map((p, i) => ({ t: i * 0.6, pitches: [p, p + 12], played: [p], dur: 0.5 })),
    },
    {
      name: 'Only lower of a twelfth (C3 instead of C3+G4)',
      steps: Array.from({ length: 16 }, (_, i) => 36 + i * 2).map((p, i) => ({ t: i * 0.6, pitches: [p, p + 19], played: [p], dur: 0.5 })),
    },
    {
      name: 'Chord missing the octave doubling',
      steps: [0, 1, 2, 3, 4, 5].map((i) => ({ t: i * 0.9, pitches: [48, 60, 64, 67].map((x) => x + i), played: [48, 64, 67].map((x) => x + i), dur: 0.8 })),
    },
    {
      name: 'Only upper octave played',
      steps: [48, 50, 52, 53, 55].map((p, i) => ({ t: i * 0.6, pitches: [p, p + 12], played: [p + 12], dur: 0.5 })),
    },
    {
      name: 'Wrong chord (Am instead of C)',
      steps: [0, 1, 2].map((i) => ({ t: i * 0.9, pitches: [60, 64, 67], played: [57, 60, 64], dur: 0.8 })),
    },
  ];
}
