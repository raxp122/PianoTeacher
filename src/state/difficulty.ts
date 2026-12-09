import { useEffect, useState } from 'react';
import { estimateDifficulty, type Difficulty } from '../songs/difficulty';
import { loadSong } from './library';

const cache = new Map<string, Difficulty | null>();
const pending = new Map<string, Promise<Difficulty | null>>();

/** Difficulty of a library song (computed once per version, in the background). */
export function useDifficulty(id: string, version: number): Difficulty | null {
  const key = `${id}:${version}`;
  const [d, setD] = useState<Difficulty | null>(cache.get(key) ?? null);
  useEffect(() => {
    if (cache.has(key)) { setD(cache.get(key)!); return; }
    let alive = true;
    let p = pending.get(key);
    if (!p) {
      p = loadSong(id).then((s) => (s ? estimateDifficulty(s) : null)).catch(() => null);
      pending.set(key, p);
    }
    void p.then((r) => { cache.set(key, r); pending.delete(key); if (alive) setD(r); });
    return () => { alive = false; };
  }, [key, id]);
  return d;
}
