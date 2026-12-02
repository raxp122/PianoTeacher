import { dbAll, dbClear, dbPut, STORES, type StoreName } from './db';
import { keyPrefix } from './profile';

/**
 * Full backup of everything the app keeps in this browser: settings,
 * progress and stats (localStorage "pt.*") and the IndexedDB stores
 * (imported MIDI files, recordings…). Binary data is base64-encoded.
 */
export interface Backup {
  app: 'pianoteacher';
  version: 1;
  exportedAt: string;
  local: Record<string, string>;
  db: Partial<Record<StoreName, unknown[]>>;
}

const BIN = '__bin64';

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** Deep-copy a value replacing ArrayBuffers by { __bin64 } markers (and back). */
export function encode(v: unknown): unknown {
  if (v instanceof ArrayBuffer) return { [BIN]: toBase64(v) };
  if (ArrayBuffer.isView(v)) return { [BIN]: toBase64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}

export function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o[BIN] === 'string' && Object.keys(o).length === 1) return fromBase64(o[BIN] as string);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

export async function createBackup(): Promise<Backup> {
  const local: Record<string, string> = {};
  const prefix = keyPrefix();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      // Keys of the active profile, saved under their canonical "pt." names.
      if (k && k.startsWith(prefix) && k !== 'pt.profiles') local['pt.' + k.slice(prefix.length)] = localStorage.getItem(k) ?? '';
    }
  } catch { /* storage unavailable */ }
  const db: Backup['db'] = {};
  for (const s of STORES) db[s] = (await dbAll(s)).map(encode);
  return { app: 'pianoteacher', version: 1, exportedAt: new Date().toISOString(), local, db };
}

export function parseBackup(text: string): Backup {
  const b = JSON.parse(text) as Backup;
  if (b?.app !== 'pianoteacher' || b.version !== 1 || typeof b.local !== 'object' || typeof b.db !== 'object') {
    throw new Error('Not a PianoTeacher backup');
  }
  return b;
}

/** Replace everything with the backup's content. */
export async function restoreBackup(b: Backup) {
  for (const s of STORES) {
    const rows = b.db[s];
    if (!rows) continue;
    await dbClear(s);
    for (const r of rows) await dbPut(s, decode(r));
  }
  try {
    const prefix = keyPrefix();
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefix) && k !== 'pt.profiles') localStorage.removeItem(k);
    for (const [k, v] of Object.entries(b.local)) {
      if (k.startsWith('pt.') && k !== 'pt.profiles') localStorage.setItem(prefix + k.slice(3), v);
    }
  } catch { /* ignore */ }
}

export async function downloadBackup() {
  const b = await createBackup();
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pianoteacher-backup-${b.exportedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
