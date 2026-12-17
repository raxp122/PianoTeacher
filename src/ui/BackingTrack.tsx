import { useEffect, useRef, useState } from 'react';
import type { PracticeEngine } from '../practice/engine';
import { getStored } from '../state/library';
import { settings } from '../state/settings';
import { chordName, flatKey } from '../songs/fromChords';
import type { Song } from '../songs/types';

/**
 * Plays the original recording under a song made from it, following the lesson:
 * same position, same speed (pitch kept), paused while the lesson waits for you.
 */
export function useBackingTrack(song: Song, engine: PracticeEngine) {
  const vol = settings.use().backingVolume;
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!song.audio) return;
    let url = '';
    let raf = 0;
    let alive = true;
    void getStored(song.id).then((st) => {
      if (!alive || !st?.audio) return;
      url = URL.createObjectURL(new Blob([st.audio.data], { type: st.audio.type }));
      const a = new Audio(url);
      a.preload = 'auto';
      a.preservesPitch = true;
      a.volume = settings.get().backingVolume;
      audio.current = a;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const t = engine.time;
        const on = engine.playing && !engine.waiting && t >= 0 && t < a.duration - 0.05 && settings.get().backingVolume > 0;
        if (!on) { if (!a.paused) a.pause(); return; }
        const rate = engine.opts.speed;
        if (Math.abs(a.playbackRate - rate) > 0.001) a.playbackRate = rate;
        if (a.paused) {
          a.currentTime = t;
          void a.play().catch(() => {});
          return;
        }
        // Keep the recording on the lesson's clock (wait mode rewinds, loops jump back…).
        if (Math.abs(a.currentTime - t) > 0.15 * Math.max(1, rate)) a.currentTime = t;
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      audio.current?.pause();
      audio.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [song, engine]);
  useEffect(() => { if (audio.current) audio.current.volume = vol; }, [vol]);
}

/** The chord sounding now and the next one, for songs made from a recording. */
export function ChordChip({ song, engine }: { song: Song; engine: PracticeEngine }) {
  const naming = settings.use().naming;
  const [idx, setIdx] = useState(-1);
  useEffect(() => {
    const cs = song.chords;
    if (!cs?.length) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = Math.max(0, engine.time);
      let i = 0;
      while (i + 1 < cs.length && cs[i + 1].time <= t + 0.02) i++;
      setIdx((p) => (p === i ? p : i));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [song, engine]);
  const cs = song.chords;
  if (!cs?.length || idx < 0) return null;
  const flats = song.key ? flatKey(song.key) : false;
  const cur = cs[idx];
  const next = cs.slice(idx + 1).find((c) => c.quality !== 'N');
  return (
    <div className="chord-chip" aria-live="polite">
      <b>{chordName(cur, naming, flats)}</b>
      {next && <span className="muted">→ {chordName(next, naming, flats)}</span>}
    </div>
  );
}
