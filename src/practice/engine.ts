import { barAt, type Hand, type Song, type SongNote } from '../songs/types';

export type Mode = 'wait' | 'rhythm' | 'listen';
export type HandSel = 'both' | 'L' | 'R';

export interface PracticeOptions {
  mode: Mode;
  hands: HandSel;
  /** What happens to the hand you're not practising. */
  otherHand: 'auto' | 'mute';
  speed: number;
  autoTempo: boolean;
  minSpeed: number;
  maxSpeed: number;
  /** Chords: all keys together (within tolerance) or in any order. */
  chordMode: 'together' | 'any';
  chordToleranceMs: number;
  /** Rhythm mode: stop and wait when you miss a note. */
  stopOnError: boolean;
  /** Rhythm mode: how early/late a note still counts (ms). */
  hitWindowMs: number;
  /** A-B loop as bar indices [start, end) or null. */
  loop: { start: number; end: number } | null;
  /** Seconds of lead-in before the first note (real time). */
  leadIn: number;
  /**
   * Wait mode "flow": how long (ms, real time) the song keeps scrolling past
   * a note before stopping. Playing on time never stutters; if the note
   * doesn't come, the song stops and glides back to it. 0 = stop exactly.
   */
  flowMs: number;
}

export const defaultOptions = (): PracticeOptions => ({
  mode: 'wait',
  hands: 'both',
  otherHand: 'auto',
  speed: 0.8,
  autoTempo: false,
  minSpeed: 0.3,
  maxSpeed: 1,
  chordMode: 'together',
  chordToleranceMs: 250,
  stopOnError: false,
  hitWindowMs: 200,
  loop: null,
  leadIn: 1.5,
  flowMs: 350,
});

export const R = {
  Pending: 0,
  Hit: 1,
  Missed: 2,
  Auto: 3,
  /** Hit, but after having been missed (rhythm + stop on error). */
  Late: 4,
} as const;

export interface Step {
  time: number;
  idx: number[];
  bar: number;
}

export interface RunSummary {
  hits: number;
  missed: number;
  wrong: number;
  accuracy: number;
  /** Mean absolute timing error in ms (rhythm mode). */
  timingMs: number | null;
  speed: number;
  nextSpeed: number;
  errorsByBar: Record<number, number>;
  durationSec: number;
}

export interface EngineEvents {
  /** The app should sound this note (other hand / listen mode). */
  onAutoNote?: (n: SongNote, speed: number) => void;
  onFinish?: (s: RunSummary) => void;
  onLoop?: (s: RunSummary) => void;
  onChange?: () => void;
}

const CHORD_WINDOW = 0.03; // seconds: notes closer than this form one step
const EARLY_ACCEPT = 0.35; // real seconds: wait mode accepts slightly early presses

export class PracticeEngine {
  readonly song: Song;
  opts: PracticeOptions;
  events: EngineEvents;
  time = 0;
  playing = false;
  waiting = false;
  /** Song time we glide back to after overshooting a missing note. */
  private rewindTo: number | null = null;
  finished = false;
  results: Uint8Array;
  steps: Step[] = [];
  stepIdx = 0;
  private autoIdx = 0;
  private pressed = new Map<number, number>();
  private stats = this.emptyStats();
  private runStart = 0;
  /** Last wrong note, for UI feedback. */
  lastWrong: { pitch: number; at: number } | null = null;

  constructor(song: Song, opts: PracticeOptions, events: EngineEvents = {}) {
    this.song = song;
    this.opts = { ...opts };
    this.events = events;
    this.results = new Uint8Array(song.notes.length);
    this.rebuild();
  }

  private emptyStats() {
    return { hits: 0, missed: 0, wrong: 0, timing: [] as number[], errorsByBar: {} as Record<number, number> };
  }

  isActive(n: SongNote): boolean {
    if (this.opts.mode === 'listen') return false;
    return this.opts.hands === 'both' || n.hand === this.opts.hands;
  }

  /** Rebuild steps after options change (hands / mode). Keeps the position. */
  setOptions(patch: Partial<PracticeOptions>) {
    this.opts = { ...this.opts, ...patch };
    if ('hands' in patch || 'mode' in patch || 'loop' in patch) {
      this.rebuild();
      this.seek(this.time < 0 ? this.loopStart() : this.time);
    }
    this.events.onChange?.();
  }

  private rebuild() {
    const steps: Step[] = [];
    this.song.notes.forEach((n, i) => {
      if (!this.isActive(n)) return;
      const last = steps[steps.length - 1];
      if (last && n.time - last.time < CHORD_WINDOW) last.idx.push(i);
      else steps.push({ time: n.time, idx: [i], bar: barAt(this.song, n.time) });
    });
    this.steps = steps;
  }

  loopStart(): number {
    const l = this.opts.loop;
    return l ? this.song.bars[l.start] ?? 0 : 0;
  }

  loopEnd(): number {
    const l = this.opts.loop;
    if (!l) return this.song.duration;
    return this.song.bars[l.end] ?? this.song.duration;
  }

  /** Jump to a song time; notes from there on become pending again. */
  seek(t: number) {
    this.time = t;
    this.waiting = false;
    this.rewindTo = null;
    this.pressed.clear();
    const notes = this.song.notes;
    for (let i = 0; i < notes.length; i++) if (notes[i].time >= t - 1e-6) this.results[i] = R.Pending;
    this.stepIdx = this.steps.findIndex((s) => s.time >= t - 1e-6);
    if (this.stepIdx < 0) this.stepIdx = this.steps.length;
    this.autoIdx = notes.findIndex((n) => n.time >= t - 1e-6);
    if (this.autoIdx < 0) this.autoIdx = notes.length;
    this.events.onChange?.();
  }

  start() {
    if (this.finished || this.time >= this.loopEnd() - 1e-3) this.finished = false;
    const from = this.time <= this.loopStart() + 1e-6 || this.time >= this.loopEnd() - 1e-3 ? this.loopStart() : this.time;
    this.seek(from);
    if (from === this.loopStart()) {
      this.time = from - this.opts.leadIn * this.opts.speed;
      this.stats = this.emptyStats();
      this.runStart = performance.now();
    }
    this.playing = true;
    this.events.onChange?.();
  }

  pause() {
    this.playing = false;
    this.events.onChange?.();
  }

  restart() {
    this.finished = false;
    this.seek(this.loopStart());
    this.start();
  }

  /** Advance by `dt` real seconds. */
  update(dt: number) {
    if (!this.playing) return;
    if (this.waiting) {
      // Glide back to the note we are waiting for.
      if (this.rewindTo !== null) {
        const diff = this.rewindTo - this.time;
        this.time += diff * Math.min(1, dt * 14);
        if (Math.abs(diff) < 0.002) { this.time = this.rewindTo; this.rewindTo = null; }
      }
      return;
    }
    const o = this.opts;
    let next = this.time + dt * o.speed;

    if (o.mode === 'wait') {
      const s = this.steps[this.stepIdx];
      const grace = (Math.max(0, o.flowMs) / 1000) * o.speed;
      if (s && next >= s.time + grace) {
        // The note didn't come in time: stop, then glide back to it.
        next = s.time + grace;
        this.waiting = true;
        if (grace > 0) this.rewindTo = s.time;
      }
    } else if (o.mode === 'rhythm') {
      const win = (o.hitWindowMs / 1000) * o.speed;
      while (this.stepIdx < this.steps.length) {
        const s = this.steps[this.stepIdx];
        if (s.time + win >= next) break;
        const pending = s.idx.filter((i) => this.results[i] === R.Pending);
        if (pending.length === 0) { this.stepIdx++; continue; }
        for (const i of pending) {
          this.results[i] = R.Missed;
          this.stats.missed++;
          this.addBarError(s.bar);
        }
        if (o.stopOnError) {
          next = s.time + win;
          this.waiting = true;
          break;
        }
        this.stepIdx++;
        this.pressed.clear();
      }
    }

    this.playAuto(next);

    this.time = next;
    const end = this.loopEnd();
    if (this.time >= end) this.finishRun();
  }

  /**
   * Auto-play notes that the user isn't responsible for, up to song time `upTo`.
   * In wait mode the accompaniment waits for you: it never runs ahead of the
   * pending note, so it sounds together with your note even when you're late.
   */
  private playAuto(upTo: number) {
    const o = this.opts;
    const notes = this.song.notes;
    const hold = o.mode === 'wait' ? this.steps[this.stepIdx]?.time ?? Infinity : Infinity;
    while (this.autoIdx < notes.length && notes[this.autoIdx].time <= upTo && notes[this.autoIdx].time < hold - 1e-6) {
      const i = this.autoIdx++;
      const n = notes[i];
      if (this.isActive(n)) continue;
      this.results[i] = R.Auto;
      if (o.mode === 'listen' || o.otherHand === 'auto') this.events.onAutoNote?.(n, o.speed);
    }
  }

  private addBarError(bar: number) {
    this.stats.errorsByBar[bar] = (this.stats.errorsByBar[bar] ?? 0) + 1;
  }

  private summary(): RunSummary {
    const { hits, missed, wrong, timing, errorsByBar } = this.stats;
    const total = hits + missed + wrong;
    const accuracy = total === 0 ? 1 : hits / total;
    let nextSpeed = this.opts.speed;
    if (this.opts.autoTempo && this.opts.mode !== 'listen') {
      if (accuracy >= 0.92) nextSpeed += 0.05;
      else if (accuracy < 0.7) nextSpeed -= 0.05;
      nextSpeed = Math.round(Math.min(this.opts.maxSpeed, Math.max(this.opts.minSpeed, nextSpeed)) * 100) / 100;
    }
    return {
      hits, missed, wrong, accuracy,
      timingMs: timing.length ? timing.reduce((a, b) => a + Math.abs(b), 0) / timing.length : null,
      speed: this.opts.speed,
      nextSpeed,
      errorsByBar: { ...errorsByBar },
      durationSec: (performance.now() - this.runStart) / 1000,
    };
  }

  private finishRun() {
    const s = this.summary();
    this.opts.speed = s.nextSpeed;
    if (this.opts.loop) {
      this.seek(this.loopStart());
      this.time = this.loopStart() - 0.6 * this.opts.speed;
      this.stats = this.emptyStats();
      this.runStart = performance.now();
      this.events.onLoop?.(s);
    } else {
      this.playing = false;
      this.finished = true;
      this.time = this.loopEnd();
      this.events.onFinish?.(s);
    }
    this.events.onChange?.();
  }

  /** Feed a key press. `now` is performance.now() in ms. */
  noteOn(pitch: number, now: number, ageMs = 0) {
    if (!this.playing || this.opts.mode === 'listen') return;
    const s = this.steps[this.stepIdx];
    if (this.opts.mode === 'wait' || this.waiting) {
      if (!s) return;
      const early = (s.time - this.time) / this.opts.speed;
      const pendingIdx = s.idx.filter((i) => this.results[i] === R.Pending || this.results[i] === R.Missed);
      const pitches = new Set(pendingIdx.map((i) => this.song.notes[i].pitch));
      if (pitches.has(pitch) && (this.waiting || early <= EARLY_ACCEPT)) {
        this.pressed.set(pitch, now);
        if (this.opts.chordMode === 'together') {
          for (const [p, t] of this.pressed) if (now - t > this.opts.chordToleranceMs) this.pressed.delete(p);
        }
        if ([...pitches].every((p) => this.pressed.has(p))) {
          for (const i of pendingIdx) {
            if (this.results[i] === R.Missed) this.results[i] = R.Late;
            else { this.results[i] = R.Hit; this.stats.hits++; }
          }
          // No jump: when played early or slightly late the song just keeps flowing.
          this.stepIdx++;
          this.pressed.clear();
          this.waiting = false;
          this.rewindTo = null;
          this.playAuto(Math.max(this.time, s.time));
        }
        this.events.onChange?.();
        return;
      }
      // Re-striking a note from the previous step is not an error.
      const prev = this.steps[this.stepIdx - 1];
      if (prev && prev.idx.some((i) => this.song.notes[i].pitch === pitch) && !pitches.has(pitch)) return;
      if (pitches.has(pitch)) return; // too early, ignore
      this.wrongNote(pitch, now, s.bar);
      return;
    }

    // Rhythm mode: find the closest pending active note with that pitch.
    // `ageMs` compensates input latency (e.g. microphone analysis delay).
    const win = (this.opts.hitWindowMs / 1000) * this.opts.speed;
    const at = this.time - (ageMs / 1000) * this.opts.speed;
    let best = -1;
    let bestDist = Infinity;
    for (let k = Math.max(0, this.stepIdx - 2); k < this.steps.length; k++) {
      const st = this.steps[k];
      if (st.time - this.time > win) break;
      for (const i of st.idx) {
        if (this.results[i] !== R.Pending || this.song.notes[i].pitch !== pitch) continue;
        const d = Math.abs(st.time - at);
        if (d <= win && d < bestDist) { best = i; bestDist = d; }
      }
    }
    if (best >= 0) {
      this.results[best] = R.Hit;
      this.stats.hits++;
      this.stats.timing.push(((at - this.song.notes[best].time) / this.opts.speed) * 1000);
      this.events.onChange?.();
    } else {
      this.wrongNote(pitch, now, barAt(this.song, Math.max(0, this.time)));
    }
  }

  private wrongNote(pitch: number, now: number, bar: number) {
    this.stats.wrong++;
    this.addBarError(bar);
    this.lastWrong = { pitch, at: now };
    this.events.onChange?.();
  }

  /** Keys to press now, with the hand that should press them. */
  hints(): Map<number, Hand> {
    const m = new Map<number, Hand>();
    if (!this.playing && !this.finished && this.time <= this.loopStart()) {
      // Before starting, show the first chord so you can place your hands.
      const s = this.steps.find((st) => st.time >= this.loopStart() - 1e-6);
      s?.idx.forEach((i) => m.set(this.song.notes[i].pitch, this.song.notes[i].hand));
      return m;
    }
    const s = this.steps[this.stepIdx];
    if (!s) return m;
    const ahead = (s.time - this.time) / this.opts.speed;
    if (this.waiting || ahead <= (this.opts.mode === 'wait' ? EARLY_ACCEPT : 0.12)) {
      for (const i of s.idx) {
        const r = this.results[i];
        const pt = this.pressed.get(this.song.notes[i].pitch);
        const stillCounts = pt !== undefined && (this.opts.chordMode === 'any' || performance.now() - pt <= this.opts.chordToleranceMs);
        if ((r === R.Pending || r === R.Missed) && !stillCounts) {
          m.set(this.song.notes[i].pitch, this.song.notes[i].hand);
        }
      }
    }
    return m;
  }

  /** Pitches that could legitimately be played right now (for guided mic detection). */
  expectedNow(): number[] {
    if (!this.playing || this.opts.mode === 'listen') return [];
    const set = new Set<number>();
    const s = this.steps[this.stepIdx];
    if (this.opts.mode === 'wait' || this.waiting) {
      s?.idx.forEach((i) => set.add(this.song.notes[i].pitch));
    } else {
      const win = Math.max(0.35, this.opts.hitWindowMs / 1000) * this.opts.speed;
      for (let k = Math.max(0, this.stepIdx - 2); k < this.steps.length; k++) {
        const st = this.steps[k];
        if (st.time - this.time > win) break;
        if (Math.abs(st.time - this.time) > win) continue;
        st.idx.forEach((i) => this.results[i] === R.Pending && set.add(this.song.notes[i].pitch));
      }
    }
    return [...set];
  }

  liveStats() {
    return this.summary();
  }
}
