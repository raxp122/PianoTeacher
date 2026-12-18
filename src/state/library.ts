import { useEffect, useState } from 'react';
import { builtinSongs } from '../songs/library';
import { songToMidi } from '../songs/arrange';
import { defaultImportOptions, describeTracks, midiToSong, parseMidi, type ImportOptions } from '../songs/midiImport';
import { arrangeLevel } from '../songs/arrangeLevel';
import { ANALYSIS_VERSION, type AudioAnalysis } from '../audio/analyze';
import type { AudioMap } from '../audio/align';
import { songFromChords } from '../songs/fromChords';
import type { Song } from '../songs/types';
import { dbAll, dbDelete, dbGet, dbPut } from './db';
import { docFromSong, docToMidi, type EditorDoc } from '../editor/doc';
import { parseMusicXml, unzipMxl } from '../songs/musicxml';
import { buildTechSong, parseTechId } from '../songs/technique';
import { buildSightSong, parseSightId } from '../songs/sight';

export interface StoredSong {
  id: string;
  title: string;
  addedAt: number;
  data: ArrayBuffer;
  options: ImportOptions;
  /** Present for songs created/edited in the editor (keeps it re-editable). */
  editorDoc?: EditorDoc;
  /** Original MusicXML for scores imported from MuseScore & co. (keeps fingering, pedal, hands). */
  musicxml?: string;
  /** Fingerprint of the original file, to spot the same file imported twice. */
  hash?: string;
  /** Library section: being learned (default), learned (to review), saved for the future. */
  shelf?: Shelf;
  /** Songs made from a recording (mp3…): the file, what was heard in it and the chosen level. */
  audio?: { data: ArrayBuffer; type: string; analysis: AudioAnalysis; level: number };
  /** A recording linked to an imported score, to play along with (offset/rate line them up). */
  backing?: { data: ArrayBuffer; type: string; map: AudioMap };
}

export type Shelf = 'learning' | 'learned' | 'future';
export const SHELVES: Shelf[] = ['learning', 'learned', 'future'];
export const shelfOf = (s: Pick<StoredSong, 'shelf'>): Shelf => s.shelf ?? 'learning';

/** SHA-256 of the file's bytes (FNV-1a fallback where WebCrypto is missing). */
export async function fingerprint(content: ArrayBuffer | string): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
  if (globalThis.crypto?.subtle) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return `fnv-${h.toString(16)}-${bytes.length}`;
}

/** An imported song made from exactly this file, if any (editor-made songs excluded). */
async function findDuplicate(hash: string): Promise<StoredSong | undefined> {
  if (imported === null) await load();
  for (const s of imported ?? []) {
    if (s.editorDoc || s.id.startsWith('fromrec-')) continue;
    const h = s.hash ?? await fingerprint(s.musicxml ?? s.data);
    if (!s.hash) s.hash = h; // memo for this session
    if (h === hash) return s;
  }
  return undefined;
}

export interface ImportResult { id: string; title: string; duplicate: boolean }

type Listener = () => void;
const listeners = new Set<Listener>();
let imported: StoredSong[] | null = null;

async function load() {
  try {
    imported = await dbAll<StoredSong>('songs');
  } catch {
    imported = [];
  }
  imported.sort((a, b) => b.addedAt - a.addedAt);
  listeners.forEach((l) => l());
}

export function useImportedSongs(): StoredSong[] | null {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    if (imported === null) void load();
    return () => { listeners.delete(l); };
  }, []);
  return imported;
}

/** Import a MIDI or MusicXML file; the same file already in the library isn't added again. */
export const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i;

export async function importMidiFile(file: File): Promise<ImportResult> {
  if (/\.(musicxml|xml|mxl)$/i.test(file.name)) return importMusicXmlFile(file);
  if (AUDIO_EXT.test(file.name) || (file.type.startsWith('audio/') && !/midi/.test(file.type))) return importAudioFile(file);
  const data = await file.arrayBuffer();
  const hash = await fingerprint(data);
  const dup = await findDuplicate(hash);
  if (dup) return { id: dup.id, title: dup.title, duplicate: true };
  const title = file.name.replace(/\.(mid|midi|kar)$/i, '').replace(/[_-]+/g, ' ').trim();
  const id = await importMidiData(data, title, `import-${Date.now().toString(36)}`, hash);
  return { id, title, duplicate: false };
}

/** Store a MIDI file in the library. Reusing an id replaces that song. */
export async function importMidiData(data: ArrayBuffer, title: string, id: string, hash?: string): Promise<string> {
  parseMidi(data); // throws if invalid
  await dbPut<StoredSong>('songs', { id, title, addedAt: Date.now(), data, options: defaultImportOptions(), ...(hash ? { hash } : {}) });
  await load();
  return id;
}

export async function updateImported(id: string, patch: Partial<Pick<StoredSong, 'title' | 'options' | 'shelf'>>) {
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return;
  await dbPut('songs', { ...s, ...patch });
  await load();
}

export async function deleteImported(id: string) {
  await dbDelete('songs', id);
  await load();
}

/** Default accompaniment level for a new recording. */
export const AUDIO_LEVEL = 2;

/** A recording: analyse it (tempo, bars, chords) and store it with a playable two-hand part. */
export async function importAudioFile(file: File): Promise<ImportResult> {
  const data = await file.arrayBuffer();
  const hash = await fingerprint(data);
  const dup = await findDuplicate(hash);
  if (dup) return { id: dup.id, title: dup.title, duplicate: true };
  const title = file.name.replace(AUDIO_EXT, '').replace(/[_-]+/g, ' ').trim();
  const { analyzeRecording } = await import('../audio/decodeAnalyze');
  const analysis = await analyzeRecording(data);
  const id = `audio-${Date.now().toString(36)}`;
  const song = songFromChords(analysis, AUDIO_LEVEL, { id, title });
  await dbPut<StoredSong>('songs', {
    id, title, addedAt: Date.now(), hash,
    data: songToMidi(song, title).slice().buffer as ArrayBuffer,
    options: defaultImportOptions(),
    audio: { data, type: file.type || 'audio/mpeg', analysis, level: AUDIO_LEVEL },
  });
  await load();
  return { id, title, duplicate: false };
}

/** Change the accompaniment level of a song made from a recording. */
export async function setAudioLevel(id: string, level: number) {
  const s = await dbGet<StoredSong>('songs', id);
  if (!s?.audio) return;
  const song = songFromChords(s.audio.analysis, level, { id, title: s.title });
  await dbPut<StoredSong>('songs', { ...s, editorDoc: undefined, data: songToMidi(song, s.title).slice().buffer as ArrayBuffer, audio: { ...s.audio, level } });
  await load();
}

export async function loadSong(id: string): Promise<Song | null> {
  const b = builtinSongs().find((s) => s.id === id);
  if (b) return b;
  const tech = parseTechId(id);
  if (tech) return buildTechSong(tech);
  const sight = parseSightId(id);
  if (sight) return buildSightSong(sight);
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return null;
  const withBacking = async (song: Song): Promise<Song> => {
    if (!s.backing) return song;
    let map = s.backing.map;
    // Lined up by an older version: line it up again (the recording is stored) and keep the result.
    const { ALIGN_VERSION } = await import('../audio/align');
    if ((map.v ?? 1) < ALIGN_VERSION) {
      try {
        map = await alignRecording(song, s.backing.data);
        await dbPut<StoredSong>('songs', { ...s, backing: { ...s.backing, map } });
      } catch { /* keep the old one */ }
    }
    return { ...song, backing: { ...map } };
  };
  if (s.musicxml && !s.editorDoc) return await withBacking({ ...parseMusicXml(s.musicxml, s.id, s.title), title: s.title });
  if (s.audio) {
    let a = s.audio.analysis;
    // Analysed by an older version: listen again (the recording is stored) and keep the result.
    if ((a.version ?? 1) < ANALYSIS_VERSION) {
      try {
        const { analyzeRecording } = await import('../audio/decodeAnalyze');
        a = await analyzeRecording(s.audio.data);
        const song = songFromChords(a, s.audio.level, { id: s.id, title: s.title });
        await dbPut<StoredSong>('songs', { ...s, data: s.editorDoc ? s.data : songToMidi(song, s.title).slice().buffer as ArrayBuffer, audio: { ...s.audio, analysis: a } });
      } catch { /* keep the old analysis */ }
    }
    const base = s.editorDoc ? midiToSong(parseMidi(s.data), { id: s.id, title: s.title }, s.options) : songFromChords(a, s.audio.level, { id: s.id, title: s.title });
    // The recording sets the timeline: keep its bars and length.
    const fromRec = songFromChords(a, s.audio.level, { id: s.id, title: s.title });
    return { ...base, bars: fromRec.bars, duration: Math.max(base.duration, a.duration), audio: true, chords: fromRec.chords, key: a.key };
  }
  return await withBacking(midiToSong(parseMidi(s.data), { id: s.id, title: s.title }, s.options));
}

/** Link a recording (mp3…) to an imported score and line it up with it. */
/** Line a score up with a recording (decoded and listened to on the device). */
async function alignRecording(song: Song, data: ArrayBuffer): Promise<AudioMap> {
  const { analyzeRecording, decodeMono, ANALYSIS_SR } = await import('../audio/decodeAnalyze');
  const { chromagram, onsetEnvelope } = await import('../audio/analyze');
  const { alignSongToRecording, ALIGN_VERSION } = await import('../audio/align');
  const a = await analyzeRecording(data.slice(0));
  const { samples } = await decodeMono(data.slice(0));
  const map = alignSongToRecording(song, a, { ...onsetEnvelope(samples, ANALYSIS_SR), chroma: chromagram(samples, ANALYSIS_SR) });
  return { ...map, v: ALIGN_VERSION };
}

/** Link a recording (mp3…) to an imported score and line it up with it. */
export async function attachRecording(id: string, file: File): Promise<void> {
  const s = await dbGet<StoredSong>('songs', id);
  const song = await loadSong(id);
  if (!s || !song) return;
  const data = await file.arrayBuffer();
  const map = await alignRecording(song, data);
  await dbPut<StoredSong>('songs', { ...s, backing: { data, type: file.type || 'audio/mpeg', map } });
  await load();
}

/** Move the linked recording earlier/later (seconds). */
export async function setRecordingOffset(id: string, offset: number) {
  const s = await dbGet<StoredSong>('songs', id);
  if (!s?.backing) return;
  await dbPut<StoredSong>('songs', { ...s, backing: { ...s.backing, map: { ...s.backing.map, offset } } });
}

export async function detachRecording(id: string) {
  const s = await dbGet<StoredSong>('songs', id);
  if (!s?.backing) return;
  await dbPut<StoredSong>('songs', { ...s, backing: undefined });
  await load();
}

export async function getStored(id: string): Promise<StoredSong | undefined> {
  return dbGet<StoredSong>('songs', id);
}

/** Save an editor document as a library song (MIDI + the editable doc). */
export async function saveEditorDoc(id: string, doc: EditorDoc): Promise<string> {
  const prev = await dbGet<StoredSong>('songs', id);
  const bytes = docToMidi(doc);
  await dbPut<StoredSong>('songs', {
    id,
    title: doc.title,
    addedAt: prev?.addedAt ?? Date.now(),
    data: bytes.slice().buffer as ArrayBuffer,
    options: defaultImportOptions(),
    editorDoc: structuredClone(doc),
    musicxml: undefined,
  });
  await load();
  return id;
}

/**
 * Document to edit for a song id. Built-in songs open as a copy (`copy`
 * is true: saving creates a new song).
 */
export async function loadEditorDoc(id: string): Promise<{ doc: EditorDoc; copy: boolean } | null> {
  const b = builtinSongs().find((s) => s.id === id);
  if (b) return { doc: docFromSong(b, b.title.split(' / ')[0]), copy: true };
  const tech = parseTechId(id);
  if (tech) { const s = buildTechSong(tech); return { doc: docFromSong(s, s.title.split(' / ')[0]), copy: true }; }
  const sight = parseSightId(id);
  if (sight) { const s = buildSightSong(sight); return { doc: docFromSong(s, s.title.split(' / ')[0]), copy: true }; }
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return null;
  if (s.editorDoc) return { doc: structuredClone(s.editorDoc), copy: false };
  if (s.musicxml) return { doc: docFromSong(parseMusicXml(s.musicxml, s.id, s.title), s.title), copy: false };
  const song = midiToSong(parseMidi(s.data), { id: s.id, title: s.title }, s.options);
  return { doc: docFromSong(song, s.title), copy: false };
}

/** Import a MusicXML score (.musicxml / .xml / compressed .mxl). */
export async function importMusicXmlFile(file: File): Promise<ImportResult> {
  const buf = await file.arrayBuffer();
  const xml = /\.mxl$/i.test(file.name) ? await unzipMxl(buf) : new TextDecoder().decode(buf);
  const hash = await fingerprint(xml);
  const dup = await findDuplicate(hash);
  if (dup) return { id: dup.id, title: dup.title, duplicate: true };
  const id = `xml-${Date.now().toString(36)}`;
  const fallback = file.name.replace(/\.(musicxml|xml|mxl)$/i, '').replace(/[_-]+/g, ' ').trim();
  const song = parseMusicXml(xml, id, fallback); // throws if not a score
  const midi = docToMidi(docFromSong(song));
  await dbPut<StoredSong>('songs', {
    id, title: song.title, addedAt: Date.now(), data: midi.slice().buffer as ArrayBuffer, options: defaultImportOptions(), musicxml: xml, hash,
  });
  await load();
  return { id, title: song.title, duplicate: false };
}

const ARR_PREFIX = /^(lvl[1-5]|arr-(melody|melodyBass|melodyChords|simplified))-/;
/** The song an arrangement was made from (itself when it isn't one). */
export const arrangementSource = (id: string) => id.replace(ARR_PREFIX, '');
/** Level of an arrangement made by level (null otherwise). */
export const arrangementLevel = (id: string) => { const m = /^lvl([1-5])-/.exec(id); return m ? Number(m[1]) : null; };

/**
 * Arrange a song at a level (1 easiest … 5) and add it to the library ("Learning").
 * Always starts from the original, also when asked from another arrangement. Returns the id.
 */
export async function createLevelArrangement(songId: string, level: number, title: string, reachL?: number): Promise<string | null> {
  const srcId = arrangementSource(songId);
  const src = await loadSong(srcId);
  if (!src) return null;
  let trackNames: Record<number, string> | undefined;
  const stored = await dbGet<StoredSong>('songs', srcId);
  if (stored?.data && !stored.musicxml) {
    try { trackNames = Object.fromEntries(describeTracks(parseMidi(stored.data)).map((t) => [t.index, t.name])); } catch { /* names are a hint only */ }
  }
  const arr = arrangeLevel(src, level, { trackNames, reachL }).song;
  const id = `lvl${level}-${srcId}`.slice(0, 120);
  await importMidiData(songToMidi(arr, title).slice().buffer as ArrayBuffer, title, id);
  return id;
}

