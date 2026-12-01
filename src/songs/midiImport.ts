import { Midi } from '@tonejs/midi';
import { handFromTrackName, splitHands } from './handSplit';
import { sortNotes, type Hand, type PedalEvent, type Song, type SongNote } from './types';

export interface TrackInfo {
  index: number;
  name: string;
  instrument: string;
  noteCount: number;
  meanPitch: number;
  percussion: boolean;
}

/** How hands are assigned for an imported song. */
export interface ImportOptions {
  /** 'auto' = from tracks if possible, else smart split; 'split' = fixed split point. */
  handMode: 'auto' | 'split';
  splitPitch: number;
  /** Per-track override: hand, 'auto' (smart split this track) or 'off' (exclude). */
  tracks: Record<number, Hand | 'auto' | 'off'>;
}

export const defaultImportOptions = (): ImportOptions => ({ handMode: 'auto', splitPitch: 60, tracks: {} });

export function describeTracks(midi: Midi): TrackInfo[] {
  return midi.tracks.map((t, index) => ({
    index,
    name: t.name || `Track ${index + 1}`,
    instrument: t.instrument?.name ?? '',
    noteCount: t.notes.length,
    meanPitch: t.notes.length ? t.notes.reduce((a, n) => a + n.midi, 0) / t.notes.length : 0,
    percussion: t.instrument?.percussion || t.channel === 9,
  }));
}

/** Decide hands per track when the user hasn't. */
export function autoTrackHands(tracks: TrackInfo[]): Record<number, Hand | 'auto' | 'off'> {
  const res: Record<number, Hand | 'auto' | 'off'> = {};
  const usable = tracks.filter((t) => t.noteCount > 0 && !t.percussion);
  for (const t of tracks) if (!usable.includes(t)) res[t.index] = 'off';
  if (usable.length === 1) {
    res[usable[0].index] = 'auto';
    return res;
  }
  const named = usable.map((t) => handFromTrackName(t.name));
  if (usable.length === 2) {
    if (named[0] && named[1] && named[0] !== named[1]) {
      usable.forEach((t, i) => (res[t.index] = named[i]!));
    } else {
      const [a, b] = usable;
      res[a.index] = a.meanPitch >= b.meanPitch ? 'R' : 'L';
      res[b.index] = res[a.index] === 'R' ? 'L' : 'R';
    }
    return res;
  }
  // Many tracks (an arrangement): by name, else by register; ambiguous ones get split.
  usable.forEach((t, i) => {
    res[t.index] = named[i] ?? (t.meanPitch >= 64 ? 'R' : t.meanPitch <= 52 ? 'L' : 'auto');
  });
  return res;
}

export function parseMidi(data: ArrayBuffer): Midi {
  return new Midi(data);
}

export function midiToSong(midi: Midi, meta: { id: string; title: string }, opts: ImportOptions): Song {
  const tracks = describeTracks(midi);
  const trackHands = { ...autoTrackHands(tracks), ...opts.tracks };
  const notes: SongNote[] = [];
  const toSplit: SongNote[] = [];
  midi.tracks.forEach((t, ti) => {
    const mode = trackHands[ti] ?? 'off';
    if (mode === 'off') return;
    for (const n of t.notes) {
      const note: SongNote = {
        pitch: n.midi,
        time: n.time,
        duration: Math.max(0.05, n.duration),
        velocity: Math.round(n.velocity * 127),
        hand: 'R',
        track: ti,
      };
      if (opts.handMode === 'split') note.hand = n.midi >= opts.splitPitch ? 'R' : 'L';
      else if (mode === 'auto') toSplit.push(note);
      else note.hand = mode;
      notes.push(note);
    }
  });
  if (toSplit.length) {
    sortNotes(toSplit);
    splitHands(toSplit).forEach((h, i) => (toSplit[i].hand = h));
  }
  sortNotes(notes);
  // Drop exact duplicates (same pitch at same time), common in arrangements.
  const dedup = notes.filter((n, i) => i === 0 || !(n.pitch === notes[i - 1].pitch && Math.abs(n.time - notes[i - 1].time) < 0.01));

  // Sustain pedal from any track (CC64).
  const pedal: PedalEvent[] = [];
  for (const t of midi.tracks) {
    for (const cc of t.controlChanges[64] ?? []) pedal.push({ time: cc.time, down: cc.value >= 0.5 });
  }
  pedal.sort((a, b) => a.time - b.time);
  const cleanPedal = pedal.filter((p, i) => i === 0 || p.down !== pedal[i - 1].down);

  const duration = Math.max(0, ...dedup.map((n) => n.time + n.duration));
  const bars = computeBars(midi, duration);
  const ts = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];
  return {
    id: meta.id,
    title: meta.title,
    level: 0,
    source: 'import',
    notes: dedup,
    pedal: cleanPedal,
    bars,
    duration,
    bpm: Math.round(midi.header.tempos[0]?.bpm ?? 120),
    timeSignature: [ts[0], ts[1]],
  };
}

function computeBars(midi: Midi, duration: number): number[] {
  const ppq = midi.header.ppq;
  const sigs = midi.header.timeSignatures.length
    ? [...midi.header.timeSignatures].sort((a, b) => a.ticks - b.ticks)
    : [{ ticks: 0, timeSignature: [4, 4] }];
  const bars: number[] = [];
  let tick = 0;
  let si = 0;
  const endTick = midi.header.secondsToTicks(duration);
  let guard = 0;
  while (tick <= endTick && guard++ < 10000) {
    while (si + 1 < sigs.length && sigs[si + 1].ticks <= tick) si++;
    const [num, den] = sigs[si].timeSignature;
    bars.push(midi.header.ticksToSeconds(tick));
    tick += (ppq * 4 * num) / den;
  }
  return bars.length ? bars : [0];
}
