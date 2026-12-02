import { useSyncExternalStore } from 'react';
import { scopedKey } from './profile';

/** Minimal persisted store (localStorage), wrapped in try/catch everywhere. */
export function createStore<T extends object>(baseKey: string, defaults: T) {
  // Each profile has its own copy of every store.
  const key = scopedKey(baseKey);
  let state: T = defaults;
  try {
    const raw = localStorage.getItem(key);
    if (raw) state = { ...defaults, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable: keep defaults */
  }
  const listeners = new Set<() => void>();
  const store = {
    get: () => state,
    set(partial: Partial<T>) {
      state = { ...state, ...partial };
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* ignore */
      }
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    use(): T {
      return useSyncExternalStore(store.subscribe, store.get, store.get);
    },
  };
  return store;
}
