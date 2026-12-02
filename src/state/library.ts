import { useEffect, useState } from 'react';
import { builtinSongs } from '../songs/library';
import { defaultImportOptions, midiToSong, parseMidi, type ImportOptions } from '../songs/midiImport';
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
}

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

export async function importMidiFile(file: File): Promise<string> {
  if (/\.(musicxml|xml|mxl)$/i.test(file.name)) return importMusicXmlFile(file);
  const data = await file.arrayBuffer();
  const title = file.name.replace(/\.(mid|midi|kar)$/i, '').replace(/[_-]+/g, ' ').trim();
  return importMidiData(data, title, `import-${Date.now().toString(36)}`);
}

/** Store a MIDI file in the library. Reusing an id replaces that song. */
export async function importMidiData(data: ArrayBuffer, title: string, id: string): Promise<string> {
  parseMidi(data); // throws if invalid
  await dbPut<StoredSong>('songs', { id, title, addedAt: Date.now(), data, options: defaultImportOptions() });
  await load();
  return id;
}

export async function updateImported(id: string, patch: Partial<Pick<StoredSong, 'title' | 'options'>>) {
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
export async function importMusicXmlFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const xml = /\.mxl$/i.test(file.name) ? await unzipMxl(buf) : new TextDecoder().decode(buf);
  const id = `xml-${Date.now().toString(36)}`;
  const fallback = file.name.replace(/\.(musicxml|xml|mxl)$/i, '').replace(/[_-]+/g, ' ').trim();
  const song = parseMusicXml(xml, id, fallback); // throws if not a score
  const midi = docToMidi(docFromSong(song));
  await dbPut<StoredSong>('songs', {
    id, title: song.title, addedAt: Date.now(), data: midi.slice().buffer as ArrayBuffer, options: defaultImportOptions(), musicxml: xml,
  });
  await load();
  return id;
}
