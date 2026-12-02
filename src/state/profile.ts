/**
 * User profiles. Each profile keeps its own data: localStorage keys are
 * namespaced ("pt.x" → "pt~<id>.x") and IndexedDB uses its own database.
 * The default profile keeps the original names, so existing data is untouched.
 */
export interface Profile { id: string; name: string; color: string }

const LIST_KEY = 'pt.profiles';
export const DEFAULT_ID = 'default';
const COLORS = ['#6d5dfc', '#f29f3d', '#10a39a', '#e0428f', '#2f7cf6', '#7cb342'];

interface ProfileState { list: Profile[]; active: string }

function read(): ProfileState {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (raw) {
      const s = JSON.parse(raw) as ProfileState;
      if (Array.isArray(s.list) && s.list.length && s.list.some((p) => p.id === s.active)) return s;
    }
  } catch { /* ignore */ }
  return { list: [{ id: DEFAULT_ID, name: '', color: COLORS[0] }], active: DEFAULT_ID };
}

let state = read();

function write() {
  try { localStorage.setItem(LIST_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

export const profiles = () => state.list;
export const activeProfile = (): Profile => state.list.find((p) => p.id === state.active) ?? state.list[0];

/** localStorage key for the active profile. */
export function scopedKey(key: string): string {
  if (key === LIST_KEY || state.active === DEFAULT_ID) return key;
  return key.replace(/^pt\./, `pt~${state.active}.`);
}

/** Prefix of the active profile's localStorage keys. */
export function keyPrefix(id = state.active): string {
  return id === DEFAULT_ID ? 'pt.' : `pt~${id}.`;
}

export function dbName(id = state.active): string {
  return id === DEFAULT_ID ? 'pianoteacher' : `pianoteacher~${id}`;
}

/** Switch profile: everything is reloaded with the new profile's data. */
export function switchProfile(id: string) {
  if (!state.list.some((p) => p.id === id) || id === state.active) return;
  state = { ...state, active: id };
  write();
  location.reload();
}

export function createProfile(name: string): Profile {
  const p = { id: Date.now().toString(36), name: name.trim().slice(0, 30) || '?', color: COLORS[state.list.length % COLORS.length] };
  state = { ...state, list: [...state.list, p] };
  write();
  return p;
}

export function renameProfile(id: string, name: string) {
  state = { ...state, list: state.list.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 30) } : p)) };
  write();
}

/** Delete a profile and all its data (not the active one, not the default). */
export function deleteProfile(id: string) {
  if (id === DEFAULT_ID || id === state.active) return;
  try {
    const prefix = keyPrefix(id);
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k);
    indexedDB.deleteDatabase(dbName(id));
  } catch { /* ignore */ }
  state = { ...state, list: state.list.filter((p) => p.id !== id) };
  write();
}
