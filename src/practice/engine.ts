import { barAt, type Hand, type Song, type SongNote } from '../songs/types';

export type Mode = 'wait' | 'rhythm' | 'listen';
export type HandSel = 'both' | 'L' | 'R';

/** Real seconds of look-ahead for scheduling the app's notes and clicks. */
const LOOKAHEAD = 0.12;
/** App notes this close to your note (song s) sound again with it when the song waited for you. */
const WITH_STEP = 0.03;

/** Pedal changes this close after a note (song seconds) go with it in Wait mode. */
const PEDAL_CATCH = 0.2;

/** A wrong key this soon after a chord was accepted counts as part of it. */
const CHORD_UNDO_MS = 80;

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
  /** Metronome clicks: off, on beats, or beats + subdivisions (eighths). */
  metronome: 'off' | 'beat' | 'sub';
  /** One bar of count-in clicks before starting (with the metronome on). */
  countIn: boolean;
  /** Score the sustain pedal against the song's pedal marks. */
  pedalCheck: boolean;
  /** When not practising the pedal: the app presses it for you (else no pedal). */
  pedalAuto: boolean;
  /** Score how hard you play compared to the song (velocity). */
  dynamics: boolean;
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
  metronome: 'off',
  countIn: true,
  pedalCheck: false,
  pedalAuto: true,
  dynamics: false,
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

/** What you actually played in a run (for the coach). */
export interface TakeHit {
  /** Song note index. */
  i: number;
  /** Song time (s) when it was played / released. */
  at: number;
  end: number | null;
  /** Timing error in real ms (rhythm mode only). */
  offMs: number | null;
  vel: number | null;
}
export interface Take {
  hits: TakeHit[];
  wrong: { pitch: number; bar: number }[];
  /** How long the song waited for you (wait mode), per step. */
  waits: { bar: number; ms: number }[];
}

export interface RunSummary {
  take: Take;
  mode: 'wait' | 'rhythm' | 'listen';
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
  /** Pedal changes done right / missed (null when not checked). */
  pedal: { ok: number; missed: number } | null;
  /** Share of notes played with roughly the right strength (null when off). */
  dynamics: number | null;
}

export interface Beat {
  time: number;
  /** 0 = downbeat, 1 = beat, 2 = subdivision */
  level: 0 | 1 | 2;
}

/** Pedal tolerance (real seconds) around each pedal mark. */
const PEDAL_TOL = 0.4;
/** Velocity difference still counted as "right dynamics". */
const DYN_TOL = 22;

export interface EngineEvents {
  /** The app should sound this note (other hand / listen mode). */
  /** `delaySec`: sound it this many seconds from now (look-ahead scheduling). */
  onAutoNote?: (n: SongNote, speed: number, delaySec: number) => void;
  onFinish?: (s: RunSummary) => void;
  onLoop?: (s: RunSummary) => void;
  onChange?: () => void;
  /** Metronome tick. */
  onBeat?: (b: Beat, delaySec: number) => void;
  /** The app does the pedal (listen mode, or when you are not practising it). */
  onAutoPedal?: (down: boolean) => void;
  /** Feedback after a note: positive = played too hard, negative = too soft. */
  onDynamics?: (diff: number) => void;
  /** Feedback on a pedal change: right or missed. */
  onPedal?: (ok: boolean) => void;
  /** A chord was played with extra wrong keys and not accepted. */
  onChordRejected?: () => void;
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
  /** Wrong keys pressed and still held down (wait mode). */
  private wrongHeld = new Set<number>();
  /** When the song started waiting for you (performance.now ms). */
  private waitStart: number | null = null;
  /** Last accepted step, so a wrong key arriving right after can undo it. */
  private lastAccept: { at: number; stepIdx: number; prev: [number, number][] } | null = null;
  private stats = this.emptyStats();
  private runStart = 0;
  /** Last wrong note, for UI feedback. */
  lastWrong: { pitch: number; at: number } | null = null;
  /** Beat grid of the song (without count-in). */
  readonly beats: Beat[];
  private countInBeats: Beat[] = [];
  private lastBeat = -Infinity;
  private beatIdx = 0;
  /** Per song pedal event: 0 pending, 1 ok, 2 missed. */
  pedalResults: Uint8Array;
  private pedalIdx = 0;
  private autoPedalIdx = 0;
  private userPedal: { t: number; down: boolean; used: boolean }[] = [];

  constructor(song: Song, opts: PracticeOptions, events: EngineEvents = {}) {
    this.song = song;
    this.opts = { ...opts };
    this.events = events;
    this.results = new Uint8Array(song.notes.length);
    this.pedalResults = new Uint8Array(song.pedal.length);
    this.beats = computeBeats(song);
    this.rebuild();
  }

  get pedalChecked() {
    return this.opts.pedalCheck && this.opts.mode !== 'listen' && this.song.pedal.length > 0;
  }

  /** Pedal state the song asks for at time t. */
  expectedPedal(t = this.time): boolean {
    let down = false;
    for (const p of this.song.pedal) {
      if (p.time > t) break;
      down = p.down;
    }
    return down;
  }

  /** Next pedal change and how far ahead it is (real seconds). */
  nextPedalChange(): { down: boolean; inSec: number } | null {
    const p = this.song.pedal.find((e) => e.time >= this.time - 0.05);
    return p ? { down: p.down, inSec: (p.time - this.time) / this.opts.speed } : null;
  }

  private emptyStats() {
    return {
      hits: 0, missed: 0, wrong: 0, timing: [] as number[], errorsByBar: {} as Record<number, number>,
      pedalOk: 0, pedalMissed: 0, dyn: [] as number[],
      take: { hits: [], wrong: [], waits: [] } as Take,
    };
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
    this.lastAccept = null;
    this.waiting = false;
    this.waitStart = null;
    this.rewindTo = null;
    this.pressed.clear();
    const notes = this.song.notes;
    for (let i = 0; i < notes.length; i++) if (notes[i].time >= t - 1e-6) this.results[i] = R.Pending;
    this.stepIdx = this.steps.findIndex((s) => s.time >= t - 1e-6);
    if (this.stepIdx < 0) this.stepIdx = this.steps.length;
    this.autoIdx = notes.findIndex((n) => n.time >= t - 1e-6);
    if (this.autoIdx < 0) this.autoIdx = notes.length;
    this.lastBeat = t - 1e-4;
    this.countInBeats = [];
    const ped = this.song.pedal;
    for (let i = 0; i < ped.length; i++) if (ped[i].time >= t - 1e-6) this.pedalResults[i] = 0;
    this.pedalIdx = firstAtOrAfter(ped, t);
    this.autoPedalIdx = this.pedalIdx;
    this.userPedal = [];
    this.events.onChange?.();
  }

  start() {
    if (this.finished || this.time >= this.loopEnd() - 1e-3) this.finished = false;
    const from = this.time <= this.loopStart() + 1e-6 || this.time >= this.loopEnd() - 1e-3 ? this.loopStart() : this.time;
    this.seek(from);
    if (from === this.loopStart()) {
      this.time = from - this.leadInSong();
      this.lastBeat = this.time - 1e-4;
      this.countInBeats = this.makeCountIn();
      this.stats = this.emptyStats();
      this.runStart = performance.now();
      // The pedal state the song starts with.
      if (!this.pedalChecked && this.opts.pedalAuto) this.events.onAutoPedal?.(this.expectedPedal(from));
    }
    this.playing = true;
    this.events.onChange?.();
  }

  /**
   * Start by playing: while stopped, pressing a note of the first step to play
   * starts the song right there (no count-in) and counts that note.
   * Returns true when the note started the song.
   */
  startOnNote(pitch: number, now: number, ageMs = 0, velocity?: number): boolean {
    if (this.playing || this.opts.mode === 'listen') return false;
    const atStart = this.finished || this.time <= this.loopStart() + 1e-6 || this.time >= this.loopEnd() - 1e-3;
    const from = atStart ? this.loopStart() : this.time;
    const first = this.steps.find((s) => s.time >= from - 1e-6 && s.time < this.loopEnd());
    if (!first || !first.idx.some((i) => this.song.notes[i].pitch === pitch)) return false;
    this.finished = false;
    this.seek(from);
    // In rhythm mode the note that starts the song is, by definition, on time.
    this.time = first.time + (this.opts.mode === 'rhythm' ? (ageMs / 1000) * this.opts.speed : 0);
    this.lastBeat = this.time - 1e-4;
    if (atStart) {
      this.stats = this.emptyStats();
      this.runStart = performance.now();
      if (!this.pedalChecked && this.opts.pedalAuto) this.events.onAutoPedal?.(this.expectedPedal(from));
    }
    // Sound whatever the app plays before/at this point (other hand at the same time).
    this.playing = true;
    this.noteOn(pitch, now, ageMs, velocity);
    this.events.onChange?.();
    return true;
  }

  /** Lead-in in song seconds: one bar of clicks with count-in, else `leadIn`. */
  private leadInSong(): number {
    const ci = this.opts.countIn && this.opts.metronome !== 'off';
    if (ci) {
      const len = this.beatLenAt(this.loopStart());
      return len * this.song.timeSignature[0];
    }
    return this.opts.leadIn * this.opts.speed;
  }

  private beatLenAt(t: number): number {
    const b = this.beats.filter((x) => x.level < 2);
    for (let i = 0; i < b.length - 1; i++) if (b[i + 1].time > t + 1e-6) return b[i + 1].time - b[i].time;
    return 60 / this.song.bpm;
  }

  private makeCountIn(): Beat[] {
    if (!(this.opts.countIn && this.opts.metronome !== 'off')) return [];
    const start = this.loopStart();
    const len = this.beatLenAt(start);
    const n = this.song.timeSignature[0];
    const out: Beat[] = [];
    for (let k = n; k >= 1; k--) out.push({ time: start - k * len, level: k === n ? 0 : 1 });
    return out;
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
        if (!this.waiting) {
          this.waitStart = performance.now();
          // The song stops: what the app played past your note will be
          // played again, in time, once you play it.
          this.rewindAuto(s.time);
        }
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

    // Notes and clicks are scheduled a little ahead on the audio clock, so
    // they come out evenly whatever the frame rate.
    const ahead = next + LOOKAHEAD * o.speed;
    // (When the song has just stopped for you, everything up to here is already scheduled.)
    if (!(o.mode === 'wait' && this.waiting)) {
      this.playAuto(next, ahead);
      this.tickBeats(next, ahead);
    }
    this.tickPedal(next);

    this.time = next;
    const end = this.loopEnd();
    if (this.time >= end) this.finishRun();
  }

  /**
   * Auto-play notes that the user isn't responsible for, up to song time `upTo`.
   * In wait mode the accompaniment waits for you: it never runs ahead of the
   * pending note, so it sounds together with your note even when you're late.
   */
  private playAuto(base: number, upTo: number) {
    const o = this.opts;
    const notes = this.song.notes;
    // In wait mode the accompaniment keeps its own time while you play,
    // late or early: it only stops where the song would stop for a missing
    // note (nothing is scheduled past that point).
    upTo = Math.min(upTo, this.stopPoint());
    while (this.autoIdx < notes.length && notes[this.autoIdx].time <= upTo) {
      const i = this.autoIdx++;
      const n = notes[i];
      if (this.isActive(n)) continue;
      this.results[i] = R.Auto;
      const delay = Math.max(0, (n.time - base) / o.speed);
      if (o.mode === 'listen' || o.otherHand === 'auto') this.events.onAutoNote?.(n, o.speed, delay);
    }
  }

  /** Song time where the song would stop for your next note (wait mode). */
  private stopPoint(): number {
    const o = this.opts;
    const s = o.mode === 'wait' ? this.steps[this.stepIdx] : undefined;
    return s ? s.time + (Math.max(0, o.flowMs) / 1000) * o.speed : Infinity;
  }

  /** Forget the app's notes and clicks after song time `t` (they'll be played again from there). */
  private rewindAuto(t: number) {
    const notes = this.song.notes;
    while (this.autoIdx > 0 && notes[this.autoIdx - 1].time > t + 1e-6) this.autoIdx--;
    this.lastBeat = Math.min(this.lastBeat, t);
  }

  /** Sound the app's notes that go with your note at song time `t` (after a stop). */
  private replayWithStep(t: number) {
    const o = this.opts;
    if (o.otherHand !== 'auto') return;
    const notes = this.song.notes;
    for (let i = 0; i < notes.length && notes[i].time <= t + WITH_STEP; i++) {
      const n = notes[i];
      if (n.time < t - WITH_STEP || this.isActive(n)) continue;
      this.events.onAutoNote?.(n, o.speed, 0);
    }
    // Everything up to here has now been played.
    while (this.autoIdx < notes.length && notes[this.autoIdx].time <= t + WITH_STEP) this.autoIdx++;
  }

  private tickBeats(base: number, upTo: number) {
    const m = this.opts.metronome;
    if (m === 'off') return;
    // In wait mode don't click past where the song would stop.
    upTo = Math.min(upTo, this.stopPoint());
    const emit = (b: Beat) => {
      if (b.time > this.lastBeat && b.time <= upTo) {
        if (b.level < 2 || m === 'sub') this.events.onBeat?.(b, Math.max(0, (b.time - base) / this.opts.speed));
      }
    };
    for (const b of this.countInBeats) emit(b);
    // Beats are sorted: move a cursor instead of scanning everything.
    while (this.beatIdx > 0 && this.beats[this.beatIdx - 1].time > this.lastBeat) this.beatIdx--;
    while (this.beatIdx < this.beats.length && this.beats[this.beatIdx].time <= this.lastBeat) this.beatIdx++;
    while (this.beatIdx < this.beats.length && this.beats[this.beatIdx].time <= upTo) emit(this.beats[this.beatIdx++]);
    this.lastBeat = Math.max(this.lastBeat, upTo);
  }

  /** Send the app's pedal changes up to song time `upTo` now. */
  private flushAutoPedal(upTo: number) {
    if (this.pedalChecked || !this.opts.pedalAuto) return;
    const ped = this.song.pedal;
    while (this.autoPedalIdx < ped.length && ped[this.autoPedalIdx].time <= upTo) {
      this.events.onAutoPedal?.(ped[this.autoPedalIdx++].down);
    }
  }

  private tickPedal(upTo: number) {
    const ped = this.song.pedal;
    if (!this.pedalChecked) {
      // The app handles the pedal for you (unless the pedal is off).
      if (!this.opts.pedalAuto) { this.autoPedalIdx = firstAtOrAfter(ped, upTo); return; }
      const hold = this.opts.mode === 'wait' ? this.steps[this.stepIdx]?.time ?? Infinity : Infinity;
      while (this.autoPedalIdx < ped.length && ped[this.autoPedalIdx].time <= upTo && ped[this.autoPedalIdx].time < hold) {
        this.events.onAutoPedal?.(ped[this.autoPedalIdx++].down);
      }
      return;
    }
    const tol = PEDAL_TOL * this.opts.speed;
    while (this.pedalIdx < ped.length && ped[this.pedalIdx].time + tol < upTo) {
      const i = this.pedalIdx++;
      if (this.pedalResults[i] !== 0) continue;
      // Already in the right state (e.g. kept down across a "down" mark) also counts.
      const ok = this.matchPedal(i);
      this.pedalResults[i] = ok ? 1 : 2;
      if (ok) this.stats.pedalOk++;
      else { this.stats.pedalMissed++; this.addBarError(barAt(this.song, ped[i].time)); }
      this.events.onPedal?.(ok);
    }
  }

  private matchPedal(i: number): boolean {
    const e = this.song.pedal[i];
    const tol = PEDAL_TOL * this.opts.speed;
    const u = this.userPedal.find((x) => !x.used && x.down === e.down && Math.abs(x.t - e.time) <= tol);
    if (u) { u.used = true; return true; }
    return false;
  }

  /** Feed a sustain pedal change. */
  pedal(down: boolean, ageMs = 0) {
    if (!this.playing || !this.pedalChecked) return;
    const t = this.time - (ageMs / 1000) * this.opts.speed;
    this.userPedal.push({ t, down, used: false });
    if (this.userPedal.length > 64) this.userPedal.shift();
    // Immediate feedback when it matches an upcoming/just-passed mark.
    const ped = this.song.pedal;
    const tol = PEDAL_TOL * this.opts.speed;
    for (let i = this.pedalIdx; i < ped.length && ped[i].time <= t + tol; i++) {
      if (this.pedalResults[i] !== 0 || ped[i].down !== down || Math.abs(ped[i].time - t) > tol) continue;
      if (this.matchPedal(i)) {
        this.pedalResults[i] = 1;
        this.stats.pedalOk++;
        this.events.onPedal?.(true);
      }
      break;
    }
    this.events.onChange?.();
  }

  private addBarError(bar: number) {
    this.stats.errorsByBar[bar] = (this.stats.errorsByBar[bar] ?? 0) + 1;
  }

  private summary(): RunSummary {
    const { hits, missed, wrong, timing, errorsByBar, pedalOk, pedalMissed, dyn } = this.stats;
    const total = hits + missed + wrong;
    const accuracy = total === 0 ? 1 : hits / total;
    let nextSpeed = this.opts.speed;
    if (this.opts.autoTempo && this.opts.mode !== 'listen') {
      if (accuracy >= 0.92) nextSpeed += 0.05;
      else if (accuracy < 0.7) nextSpeed -= 0.05;
      nextSpeed = Math.round(Math.min(this.opts.maxSpeed, Math.max(this.opts.minSpeed, nextSpeed)) * 100) / 100;
    }
    return {
      take: this.stats.take, mode: this.opts.mode,
      hits, missed, wrong, accuracy,
      timingMs: timing.length ? timing.reduce((a, b) => a + Math.abs(b), 0) / timing.length : null,
      speed: this.opts.speed,
      nextSpeed,
      errorsByBar: { ...errorsByBar },
      durationSec: (performance.now() - this.runStart) / 1000,
      pedal: this.pedalChecked ? { ok: pedalOk, missed: pedalMissed } : null,
      dynamics: this.opts.dynamics && dyn.length ? dyn.filter((d) => Math.abs(d) <= DYN_TOL).length / dyn.length : null,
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

  /** Feed a key release (wait mode tracks wrong keys still held). */
  noteOff(pitch: number) {
    this.wrongHeld.delete(pitch);
    const hits = this.stats.take.hits;
    for (let k = hits.length - 1; k >= 0 && k >= hits.length - 24; k--) {
      const h = hits[k];
      if (h.end === null && this.song.notes[h.i].pitch === pitch) { h.end = Math.max(h.at, this.time); break; }
    }
  }

  /** Feed a key press. `now` is performance.now() in ms. */
  noteOn(pitch: number, now: number, ageMs = 0, velocity?: number) {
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
          // A chord with extra wrong keys held down doesn't count: play it clean.
          if (this.wrongHeld.size) {
            this.pressed.clear();
            this.events.onChordRejected?.();
            this.events.onChange?.();
            return;
          }
          const wasWaiting = this.waiting;
          this.lastAccept = { at: now, stepIdx: this.stepIdx, prev: pendingIdx.map((i) => [i, this.results[i]]) };
          for (const i of pendingIdx) {
            if (this.results[i] === R.Missed) this.results[i] = R.Late;
            else { this.results[i] = R.Hit; this.stats.hits++; }
            this.stats.take.hits.push({ i, at: this.time, end: null, offMs: null, vel: velocity ?? null });
          }
          if (this.waiting && this.waitStart !== null) this.stats.take.waits.push({ bar: s.bar, ms: Math.min(20000, performance.now() - this.waitStart) });
          this.waitStart = null;
          if (velocity !== undefined) this.checkDynamics(pendingIdx, velocity);
          // No jump: when played early or slightly late the song just keeps flowing.
          this.stepIdx++;
          this.pressed.clear();
          this.waiting = false;
          this.rewindTo = null;
          // The app's pedal follows your note right away (lift and press
          // again), so a bass you play early and let go is still held.
          this.flushAutoPedal(s.time + PEDAL_CATCH * this.opts.speed);
          // If the song had stopped for you, what the app plays with this
          // note sounds again now, together with it; the rest follows in time.
          if (wasWaiting) this.replayWithStep(s.time);
          this.playAuto(this.time, this.time + LOOKAHEAD * this.opts.speed);
        }
        this.events.onChange?.();
        return;
      }
      // Re-striking a note from the previous step is not an error.
      const prev = this.steps[this.stepIdx - 1];
      if (prev && prev.idx.some((i) => this.song.notes[i].pitch === pitch) && !pitches.has(pitch)) return;
      if (pitches.has(pitch)) return; // too early, ignore
      this.wrongHeld.add(pitch);
      // A wrong key struck together with the chord (just after its last right
      // note): take the chord back.
      const la = this.lastAccept;
      if (la && la.stepIdx === this.stepIdx - 1 && now - la.at <= CHORD_UNDO_MS) {
        for (const [i, r] of la.prev) {
          if (this.results[i] === R.Hit) this.stats.hits--;
          this.results[i] = r;
        }
        this.stats.take.hits = this.stats.take.hits.filter((h) => !la.prev.some(([i]) => i === h.i));
        this.stepIdx = la.stepIdx;
        this.pressed.clear();
        this.lastAccept = null;
        this.events.onChordRejected?.();
      }
      this.wrongNote(pitch, now, this.steps[this.stepIdx].bar);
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
      const off = ((at - this.song.notes[best].time) / this.opts.speed) * 1000;
      this.stats.timing.push(off);
      this.stats.take.hits.push({ i: best, at, end: null, offMs: off, vel: velocity ?? null });
      if (velocity !== undefined) this.checkDynamics([best], velocity);
      this.events.onChange?.();
    } else {
      this.wrongNote(pitch, now, barAt(this.song, Math.max(0, this.time)));
    }
  }

  private checkDynamics(idx: number[], velocity: number) {
    if (!this.opts.dynamics || !idx.length) return;
    const target = idx.reduce((a, i) => a + this.song.notes[i].velocity, 0) / idx.length;
    const diff = velocity - target;
    this.stats.dyn.push(diff);
    this.events.onDynamics?.(diff);
  }

  private wrongNote(pitch: number, now: number, bar: number) {
    this.stats.wrong++;
    this.stats.take.wrong.push({ pitch, bar });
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

  /** Expected notes with their hand (before starting: the first chord). */
  expectedWithHands(): { pitch: number; hand: Hand }[] {
    if (!this.playing) return [...this.hints()].map(([pitch, hand]) => ({ pitch, hand }));
    const set = new Set(this.expectedNow());
    const out: { pitch: number; hand: Hand }[] = [];
    const seen = new Set<string>();
    for (let k = Math.max(0, this.stepIdx - 2); k < Math.min(this.steps.length, this.stepIdx + 3); k++) {
      for (const i of this.steps[k].idx) {
        const n = this.song.notes[i];
        const key = `${n.pitch}${n.hand}`;
        if (set.has(n.pitch) && !seen.has(key)) { seen.add(key); out.push({ pitch: n.pitch, hand: n.hand }); }
      }
    }
    return out;
  }

  /**
   * Easy play: the notes any key should sound now — the first chord before starting, the chord
   * you're waiting on (wait mode), or the nearest pending step within reach (rhythm mode).
   */
  easyTargets(): number[] {
    if (this.opts.mode === 'listen') return [];
    if (!this.playing) return this.finished ? [] : [...this.hints().keys()];
    const pending = (st: Step) => st.idx.filter((i) => this.results[i] === R.Pending || this.results[i] === R.Missed).map((i) => this.song.notes[i].pitch);
    if (this.opts.mode === 'wait' || this.waiting) {
      const st = this.steps[this.stepIdx];
      return st ? pending(st) : [];
    }
    const win = Math.max(0.35, this.opts.hitWindowMs / 1000) * this.opts.speed;
    let best: Step | null = null;
    for (let k = Math.max(0, this.stepIdx - 2); k < this.steps.length; k++) {
      const st = this.steps[k];
      if (st.time - this.time > win) break;
      if (Math.abs(st.time - this.time) > win || !pending(st).length) continue;
      if (!best || Math.abs(st.time - this.time) < Math.abs(best.time - this.time)) best = st;
    }
    return best ? pending(best) : [];
  }

  /** "Only right notes": may this key sound now? (Expected notes, or a note of the chord just played.) */
  guardAllows(pitch: number): boolean {
    if (this.opts.mode === 'listen' || this.finished) return true;
    if (!this.playing) return this.hints().has(pitch);
    if (this.expectedNow().includes(pitch)) return true;
    const prev = this.steps[this.stepIdx - 1];
    return !!prev && prev.idx.some((i) => this.song.notes[i].pitch === pitch);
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

function firstAtOrAfter(list: { time: number }[], t: number): number {
  const i = list.findIndex((e) => e.time >= t - 1e-6);
  return i < 0 ? list.length : i;
}

/** Beat grid from the bar list and time signature (handles a pickup bar). */
export function computeBeats(song: Song): Beat[] {
  const n = Math.max(1, song.timeSignature[0]);
  const bars = song.bars;
  const out: Beat[] = [];
  const barLen = (i: number) => (bars[i + 1] ?? song.duration) - bars[i];
  const full = bars.length > 2 ? barLen(1) : bars.length > 1 ? barLen(0) : (60 / song.bpm) * n;
  for (let i = 0; i < bars.length; i++) {
    let len = barLen(i);
    if (i === bars.length - 1 && len < full * 0.99) len = full;
    const beat = (i === 0 && len < full * 0.99 ? full : len) / n;
    // Pickup bar: place beats backwards from the next bar.
    const startT = i === 0 && len < full * 0.99 ? bars[i] + len - Math.floor(len / beat + 1e-6) * beat : bars[i];
    for (let k = 0; ; k++) {
      const t = startT + k * beat;
      if (t >= bars[i] + len - 1e-6) break;
      const isDown = Math.abs(t - bars[i]) < 1e-6 && !(i === 0 && len < full * 0.99);
      out.push({ time: t, level: isDown ? 0 : 1 });
      out.push({ time: t + beat / 2, level: 2 });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}
