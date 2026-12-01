import { useSyncExternalStore } from 'react';

/** Minimal persisted store (localStorage), wrapped in try/catch everywhere. */
export function createStore<T extends object>(key: string, defaults: T) {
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
