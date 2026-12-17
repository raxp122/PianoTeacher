import type { AudioAnalysis, ChordSeg } from '../audio/analyze';
import { pitchClassName, type NoteNaming } from '../core/notes';
import type { PedalEvent, Song, SongNote } from './types';

/** Chord symbol shown above the notes: "C", "Am", "C/E" / "Do", "Lam", "Do/Mi"; flats in flat keys. */
export function chordName(c: Pick<ChordSeg, 'root' | 'quality' | 'bass'>, naming: NoteNaming, flats: boolean): string {
  if (c.quality === 'N') return '–';
  const pc = (p: number) => {
    const n = pitchClassName(p, naming);
    return flats && n.includes('♯') ? pitchClassName(p + 1, naming).replace(/♯$/, '') + '♭' : n;
  };
  return pc(c.root) + (c.quality === 'min' ? 'm' : '') + (c.bass != null && c.bass !== c.root ? `/${pc(c.bass)}` : '');
}

/** Keys written with flats (F, B♭, E♭… and their relative minors). */
export function flatKey(key: { root: number; minor: boolean }): boolean {
  const major = key.minor ? (key.root + 3) % 12 : key.root;
  return [5, 10, 3, 8, 1].includes(major);
}

export interface ChordMark { time: number; root: number; quality: ChordSeg['quality']; bass?: number }

/** Bar start times from the beats (a pickup bar at 0 if the first downbeat comes later). */
export function barTimes(a: AudioAnalysis): number[] {
  const bars: number[] = [];
  for (let i = a.downbeat; i < a.beats.length; i += a.beatsPerBar) bars.push(a.beats[i]);
  if (!bars.length || bars[0] > 0.05) bars.unshift(0);
  return bars;
}

const third = (c: ChordMark) => (c.root + (c.quality === 'min' ? 3 : 4)) % 12;
const triad = (c: ChordMark) => [c.root, third(c), (c.root + 7) % 12];

type Voicing = number[];

/**
 * Close-position voicing of `pcs` around C4–E5 chosen like a pianist would:
 * the hand moves little and the top note moves by step when it can.
 * `lift` asks for a higher position (used to vary a repeated phrase).
 */
function voice(pcs: number[], prev: Voicing | null, lift = 0, home = 64): Voicing {
  const options: Voicing[] = [];
  for (let base = 55; base <= 69; base++) {
    if (!pcs.includes(base % 12)) continue;
    const v = [base];
    while (v.length < pcs.length) {
      let p = v[v.length - 1] + 1;
      while (!pcs.includes(p % 12) || v.some((q) => q % 12 === p % 12)) p++;
      v.push(p);
    }
    if (v[v.length - 1] <= 81) options.push(v);
  }
  const centre = (v: Voicing) => v.reduce((a, b) => a + b, 0) / v.length;
  // Stay near the last position, drifting towards the register of the section.
  const target = (prev ? 0.6 * centre(prev) + 0.4 * home : home) + lift;
  const top = (v: Voicing) => v[v.length - 1];
  const cost = (v: Voicing) => {
    let c = Math.abs(centre(v) - target);
    if (prev) { const d = Math.abs(top(v) - top(prev)); c += d === 0 ? 0.4 : d <= 2 ? 0 : 0.35 * (d - 2); }
    return c;
  };
  options.sort((a, b) => cost(a) - cost(b));
  return options[0];
}

/** Bass note for a pitch class, near the previous bass (a smooth line), within E2–E3. */
function bassNote(pc: number, prev: number | null): number {
  const cands = [28, 40, 52].map((o) => o + ((pc - 28 + 120) % 12)).filter((p) => p >= 36 && p <= 55);
  const ref = prev ?? 43;
  return cands.sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref))[0];
}

type Intensity = 0 | 1 | 2; // soft, normal, full

interface Piece { t0: number; t1: number; c: ChordMark; bar: number }

/**
 * Two hands from the chords. The level is the ceiling of difficulty; inside it the
 * accompaniment follows the recording like a pianist would:
 * - quieter sections play sparser, louder ones fuller (octaves, accents);
 * - the rhythm takes the band's accents (straight eighths or a triplet feel);
 * - the bass walks to the next chord at the end of every 4-bar phrase (from level 2);
 * - a phrase that comes back is voiced higher or broken differently;
 * - the bass follows the recording's inversions, the top note moves by step, long chords get colour.
 *
 * Levels: 1 chord + root held · 2 chord on the strong beats · 3 chord on the beats and the band's
 * pushes, root + fifth · 4 band rhythm, 1-5-8 bass, pedal · 5 broken chords (eighths or triplets), octaves.
 */
export function songFromChords(a: AudioAnalysis, level: number, meta: { id: string; title: string }): Song & { chords: ChordMark[] } {
  const bars = barTimes(a);
  const beats = a.beats;
  const bpb = a.beatsPerBar;
  const triplet = a.feel === 'triplet';
  const notes: SongNote[] = [];
  const pedal: PedalEvent[] = [];
  const loudAt = (t: number) => {
    if (!a.loud?.length) return 0.6;
    let i = 0;
    while (i + 1 < beats.length && beats[i + 1] <= t) i++;
    return a.loud[i] ?? 0.6;
  };
  const add = (pitch: number, time: number, end: number, hand: 'L' | 'R', accent = 0) => {
    const duration = Math.max(0.08, (end - time) * 0.92);
    const velocity = Math.round(Math.max(36, Math.min(110, 50 + 42 * loudAt(time) + accent + (hand === 'L' ? 4 : 0))));
    notes.push({ pitch, time, duration, velocity, hand, track: hand === 'R' ? 0 : 1 });
  };
  const beatsIn = (t0: number, t1: number) => {
    const out: number[] = [];
    for (let i = 0; i < beats.length; i++) if (beats[i] >= t0 - 0.03 && beats[i] < t1 - 0.03) out.push(i);
    return out;
  };
  const posInBar = (i: number) => ((i - a.downbeat) % bpb + bpb) % bpb;
  const isStrong = (i: number) => posInBar(i) === 0 || (bpb === 4 && posInBar(i) === 2);
  const beatLen = (i: number) => (beats[i + 1] ?? beats[i] + 60 / a.bpm) - beats[i];

  /* ---- sections: intensity per bar, relative to the song ---- */
  const edges = [...bars, a.duration];
  const barLoud = bars.map((b, k) => {
    const ii = beatsIn(b, edges[k + 1]);
    return ii.length && a.loud ? ii.reduce((s, i) => s + (a.loud![i] ?? 0), 0) / ii.length : 0.6;
  });
  const smooth = barLoud.map((_, k) => (barLoud[k - 1] ?? barLoud[k]) * 0.25 + barLoud[k] * 0.5 + (barLoud[k + 1] ?? barLoud[k]) * 0.25);
  const sorted = [...smooth].sort((x, y) => x - y);
  const q = (f: number) => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] ?? 0.6;
  const lo = q(0.3);
  const hi = q(0.7);
  const flat = hi - lo < 0.06;
  const intensity: Intensity[] = smooth.map((v) => (flat ? 1 : v <= lo ? 0 : v >= hi ? 2 : 1));
  // A section is a run of bars at the same intensity; short blips are absorbed.
  for (let k = 1; k + 1 < intensity.length; k++) if (intensity[k - 1] === intensity[k + 1] && intensity[k] !== intensity[k - 1]) intensity[k] = intensity[k - 1];

  /* ---- the band's rhythm per section: which off-beat positions are accented ---- */
  const offbeats = (k: number): number[] => {
    if (!a.groove) return triplet ? [2 / 3] : [0.5];
    let s = k;
    while (s > 0 && intensity[s - 1] === intensity[k]) s--;
    let e = k;
    while (e + 1 < bars.length && intensity[e + 1] === intensity[k]) e++;
    const ii = beatsIn(bars[s], edges[e + 1]);
    const avg = [0, 0, 0, 0, 0, 0];
    for (const i of ii) a.groove[i]?.forEach((v, j) => { avg[j] += v / ii.length; });
    const cands: [number, number][] = triplet ? [[1 / 3, avg[4]], [2 / 3, avg[5]]] : [[0.5, avg[2]], [0.25, avg[1]], [0.75, avg[3]]];
    const ref = Math.max(avg[0], 1e-6);
    return cands.filter(([, v]) => v >= 0.45 * ref).sort((x, y) => y[1] - x[1]).map(([p]) => p);
  };
  const grooveOf = bars.map((_, k) => offbeats(k));

  /* ---- chord pieces cut at bar lines ---- */
  const pieces: Piece[] = [];
  for (const c of a.chords) {
    if (c.quality === 'N') continue;
    let t = c.time;
    for (let b = 0; b < bars.length && t < c.end - 0.05; b++) {
      const bEnd = edges[b + 1];
      if (bEnd <= t + 0.05) continue;
      const end = Math.min(c.end, bEnd);
      if (end - t > 0.12) pieces.push({ t0: t, t1: end, c: { time: c.time, root: c.root, quality: c.quality, bass: c.bass }, bar: b });
      t = end;
    }
  }

  /* ---- phrases: 4 bars from the first bar with music; repeated phrases are varied ---- */
  const firstBar = pieces[0]?.bar ?? 0;
  const phraseOf = (b: number) => Math.floor((b - firstBar) / 4);
  const phraseKey = new Map<number, string>();
  for (const p of pieces) phraseKey.set(phraseOf(p.bar), (phraseKey.get(phraseOf(p.bar)) ?? '') + `${p.c.root}${p.c.quality}|`);
  const seen = new Map<string, number>();
  const occurrence = new Map<number, number>();
  for (const [ph, key] of [...phraseKey.entries()].sort((x, y) => x[0] - y[0])) {
    const n = seen.get(key) ?? 0;
    occurrence.set(ph, n);
    seen.set(key, n + 1);
  }

  let prevV: Voicing | null = null;
  let prevBass: number | null = null;
  pieces.forEach((pc, idx) => {
    const { t0, t1, c, bar } = pc;
    const inten = intensity[bar] ?? 1;
    // Quieter sections play one step sparser; the loud ones stay at the level, fuller.
    const d = Math.max(1, inten === 0 ? level - 1 : level);
    const variant = (occurrence.get(phraseOf(bar)) ?? 0) % 2;
    const phrasePos = (bar - firstBar) % 4;
    const next = pieces[idx + 1];
    const lastOfPhrase = phrasePos === 3 && (!next || next.bar !== bar) && t1 >= edges[bar + 1] - 0.05;
    const sectionStart = bar > 0 && intensity[bar - 1] !== inten && t0 <= bars[bar] + 0.05;

    // Right hand: the song's chord, coloured like a pianist when it lasts more than a bar —
    // bar 2: a suspension that resolves (sus4 → 3 on major, 9 → 1 on minor), bar 3: add9, and so on.
    const chordBar = pieces.findIndex((p) => p.c.time === c.time);
    const barsInto = chordBar >= 0 ? bar - pieces[chordBar].bar : 0;
    const tri = triad(c);
    const add9 = [third(c), (c.root + 7) % 12, (c.root + 2) % 12];
    const sus = c.quality === 'maj' ? [c.root, (c.root + 5) % 12, (c.root + 7) % 12] : [(c.root + 2) % 12, third(c), (c.root + 7) % 12];
    let first = tri;
    let second = tri;
    if (barsInto > 0 && level >= 2) {
      if (barsInto % 2 === 1) { first = sus; second = tri; } else { first = add9; second = add9; }
    } else if (barsInto % 2 === 1 && level === 1) { first = add9; second = add9; }
    // Register by section: lower and close in quiet parts, higher and brighter when the song opens up.
    const home = [61, 64, 68][inten];
    const v = voice(first, prevV, variant && barsInto === 0 ? 4 : 0, home);
    const v2 = second === first ? v : voice(second, v, 0, home);
    prevV = v2;
    // Where the suspension resolves: the beat nearest the middle of the piece.
    const innerAll = beatsIn(t0, t1);
    const midT = innerAll.length > 1 ? beats[innerAll[Math.floor(innerAll.length / 2)]] : (t0 + t1) / 2;
    const vAt = (t: number) => (t < midT - 0.03 ? v : v2);

    const bassPc = c.bass ?? c.root;
    const bass = bassNote(bassPc, prevBass);
    prevBass = bass;
    const fifthUp = bass + ((c.root + 7 - bassPc + 12) % 12 || 7);
    const inner = beatsIn(t0, t1);
    const start = (k: number, i: number) => (k === 0 ? t0 : beats[i]);
    const end = (i: number) => Math.min(t1, beats[i + 1] ?? t1);
    const acc = (i: number) => (posInBar(i) === 0 ? 10 : isStrong(i) ? 5 : 0) + (sectionStart ? 8 : 0);
    const off = grooveOf[bar] ?? [];

    /* ---- right hand ---- */
    if (d <= 1 || inner.length === 0) {
      if (v2 === v || midT <= t0 + 0.1) v.forEach((p) => add(p, t0, t1, 'R', 6));
      else { v.forEach((p) => add(p, t0, midT, 'R', 6)); v2.forEach((p) => add(p, midT, t1, 'R', 0)); }
    }
    else if (d === 2) {
      const hits = inner.filter((i, k) => k === 0 || isStrong(i));
      hits.forEach((i, k) => {
        const e = k + 1 < hits.length ? beats[hits[k + 1]] : t1;
        const st = start(k, i);
        if (vAt(st) === v && v2 !== v && e > midT + 0.1) {
          // A long hit across the resolution: hold the suspension, then resolve.
          v.forEach((p) => add(p, st, midT, 'R', acc(i)));
          v2.forEach((p) => add(p, midT, e, 'R', -4));
        } else vAt(st).forEach((p) => add(p, st, e, 'R', acc(i)));
      });
    } else if (d <= 4) {
      inner.forEach((i, k) => {
        const s = start(k, i);
        const e = end(i);
        // On level 3 only the strongest push; on 4 the band's off-beats.
        const pushes = (d === 3 ? off.slice(0, inten === 2 ? 1 : 0) : off.slice(0, inten === 0 ? 1 : 2)).map((f) => beats[i] + f * beatLen(i)).filter((x) => x > s + 0.06 && x < e - 0.06).sort((x, y) => x - y);
        const times = [s, ...pushes];
        times.forEach((ts, j) => {
          const te = times[j + 1] ?? e;
          // Off-beat hits are lighter: the top two notes only.
          const vv = vAt(ts);
          (j === 0 ? vv : vv.slice(-2)).forEach((p) => add(p, ts, te, 'R', j === 0 ? acc(i) : -6));
        });
      });
    } else {
      const pat = (w: Voicing) => { const up = [w[0], w[1], w[2], w[0] + 12]; return variant ? [up[3], up[2], up[1], up[0], up[1], up[2]] : [up[0], up[1], up[2], up[3], up[2], up[1]]; };
      const per = triplet ? 3 : 2;
      let n = 0;
      inner.forEach((i, k) => {
        const s = start(k, i);
        const e = end(i);
        for (let j = 0; j < per; j++) {
          const ts = s + ((e - s) * j) / per;
          const pattern = pat(vAt(ts));
          add(pattern[n++ % pattern.length], ts, s + ((e - s) * (j + 1)) / per, 'R', j === 0 ? acc(i) : -8);
        }
      });
    }

    /* ---- left hand ---- */
    const walk = lastOfPhrase && next && level >= 2 && inner.length >= 2;
    const walkTarget = walk ? bassNote(next.c.bass ?? next.c.root, bass) : 0;
    const lhBeats = walk ? inner.slice(0, -1) : inner;
    const lhEnd = walk ? beats[inner[inner.length - 1]] : t1;
    if (d <= 2 || lhBeats.length === 0) add(bass, t0, lhEnd, 'L', 4);
    else if (d === 3) {
      const hits = lhBeats.filter((i, k) => k === 0 || isStrong(i));
      hits.forEach((i, k) => {
        const e = k + 1 < hits.length ? beats[hits[k + 1]] : lhEnd;
        add(bass, start(k, i), e, 'L', acc(i));
        add(fifthUp, start(k, i), e, 'L', acc(i) - 6);
        if (inten === 2 && bass - 12 >= 28 && k === 0) add(bass - 12, start(k, i), e, 'L', acc(i));
      });
    } else if (d === 4) {
      const pat = [bass, fifthUp, bass + 12, fifthUp];
      lhBeats.forEach((i, k) => add(pat[posInBar(i) % 4], start(k, i), Math.min(lhEnd, end(i)), 'L', acc(i)));
    } else {
      lhBeats.forEach((i, k) => {
        const s = start(k, i);
        const e = Math.min(lhEnd, end(i));
        if (isStrong(i) || k === 0) { add(bass, s, e, 'L', acc(i)); add(bass + 12, s, e, 'L', acc(i) - 6); } else add(fifthUp, s, e, 'L', -4);
      });
    }
    if (walk) {
      // Approach the next bass by step: from a whole step away in the direction we came from.
      const dir = walkTarget >= bass ? -1 : 1;
      const step = walkTarget + dir * (Math.abs(walkTarget - bass) <= 2 ? 1 : 2);
      const i = inner[inner.length - 1];
      add(step, beats[i], t1, 'L', 2);
    }

    if (d >= 4) { pedal.push({ time: t0 + 0.02, down: true }); pedal.push({ time: Math.max(t0 + 0.05, t1 - 0.03), down: false }); }
  });

  notes.sort((x, y) => x.time - y.time || x.pitch - y.pitch);
  const chords: ChordMark[] = a.chords.map((c) => ({ time: c.time, root: c.root, quality: c.quality, ...(c.bass != null ? { bass: c.bass } : {}) }));
  return {
    id: meta.id,
    title: meta.title,
    level: Math.min(5, level),
    source: 'import',
    notes,
    pedal,
    bars,
    duration: a.duration,
    bpm: a.bpm,
    timeSignature: [bpb, 4],
    chords,
  };
}
