import { defaultOptions, type PracticeOptions, type RunSummary } from '../practice/engine';
import { createStore } from './store';

/** Practice preferences remembered between songs (loop excluded). */
export const practicePrefs = createStore<Omit<PracticeOptions, 'loop'>>('pt.practice', (() => {
  const { loop: _loop, ...rest } = defaultOptions();
  void _loop;
  return rest;
})());

export interface SongStat {
  plays: number;
  bestAccuracy: number;
  bestSpeed: number;
  lastPlayed: number;
  practiceSec: number;
}

export const songStats = createStore<Record<string, SongStat>>('pt.songStats', {});

/** One full run of a song: when, accuracy, speed, mode (w = wait, r = rhythm). */
export interface RunPoint { t: number; a: number; s: number; m: 'w' | 'r' }
export const HISTORY_MAX = 60;
export const songHistory = createStore<Record<string, RunPoint[]>>('pt.songHistory', {});

export function recordRun(songId: string, s: RunSummary, fullSong: boolean) {
  const all = songStats.get();
  const prev = all[songId] ?? { plays: 0, bestAccuracy: 0, bestSpeed: 0, lastPlayed: 0, practiceSec: 0 };
  songStats.set({
    [songId]: {
      plays: prev.plays + 1,
      // Only full runs count for the "best" record.
      bestAccuracy: fullSong ? Math.max(prev.bestAccuracy, s.accuracy) : prev.bestAccuracy,
      bestSpeed: fullSong && s.accuracy >= 0.9 ? Math.max(prev.bestSpeed, s.speed) : prev.bestSpeed,
      lastPlayed: Date.now(),
      practiceSec: prev.practiceSec + s.durationSec,
    },
  });
  if (fullSong && s.mode !== 'listen') {
    const h = songHistory.get()[songId] ?? [];
    const pt: RunPoint = { t: Date.now(), a: Math.round(s.accuracy * 1000) / 1000, s: s.speed, m: s.mode === 'rhythm' ? 'r' : 'w' };
    songHistory.set({ [songId]: [...h, pt].slice(-HISTORY_MAX) });
  }
}
