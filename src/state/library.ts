import { useEffect, useState } from 'react';
import { builtinSongs } from '../songs/library';
import { songToMidi } from '../songs/arrange';
import { defaultImportOptions, describeTracks, midiToSong, parseMidi, type ImportOptions } from '../songs/midiImport';
import { arrangeLevel } from '../songs/arrangeLevel';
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
export async function importMidiFile(file: File): Promise<ImportResult> {
  if (/\.(musicxml|xml|mxl)$/i.test(file.name)) return importMusicXmlFile(file);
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

export async function loadSong(id: string): Promise<Song | null> {
  const b = builtinSongs().find((s) => s.id === id);
  if (b) return b;
  const tech = parseTechId(id);
  if (tech) return buildTechSong(tech);
  const sight = parseSightId(id);
  if (sight) return buildSightSong(sight);
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return null;
  if (s.musicxml && !s.editorDoc) return { ...parseMusicXml(s.musicxml, s.id, s.title), title: s.title };
  return midiToSong(parseMidi(s.data), { id: s.id, title: s.title }, s.options);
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

