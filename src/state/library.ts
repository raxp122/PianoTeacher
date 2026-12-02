import { useEffect, useState } from 'react';
import { builtinSongs } from '../songs/library';
import { defaultImportOptions, midiToSong, parseMidi, type ImportOptions } from '../songs/midiImport';
import type { Song } from '../songs/types';
import { dbAll, dbDelete, dbGet, dbPut } from './db';
import { docFromSong, docToMidi, type EditorDoc } from '../editor/doc';

export interface StoredSong {
  id: string;
  title: string;
  addedAt: number;
  data: ArrayBuffer;
  options: ImportOptions;
  /** Present for songs created/edited in the editor (keeps it re-editable). */
  editorDoc?: EditorDoc;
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
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return null;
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
  const s = await dbGet<StoredSong>('songs', id);
  if (!s) return null;
  if (s.editorDoc) return { doc: structuredClone(s.editorDoc), copy: false };
  const song = midiToSong(parseMidi(s.data), { id: s.id, title: s.title }, s.options);
  return { doc: docFromSong(song, s.title), copy: false };
}
