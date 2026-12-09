import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { R, type PracticeEngine } from '../practice/engine';
import { barAt, type Song } from '../songs/types';

/** Minimal shapes of the OpenSheetMusicDisplay objects we read (kept loose on purpose). */
interface Box { AbsolutePosition: { x: number; y: number }; Size: { width: number; height: number } }
interface GNote { sourceNote: { halfTone: number; isRest(): boolean; getAbsoluteTimestamp(): { RealValue: number } }; getNoteheadSVGs?(): Element[] }
interface GEntry { PositionAndShape: Box; relInMeasureTimestamp: { RealValue: number }; graphicalVoiceEntries: { notes: GNote[] }[] }
interface GMeasure { PositionAndShape: Box; staffEntries: GEntry[]; parentSourceMeasure: { AbsoluteTimestamp: { RealValue: number }; Duration: { RealValue: number } } }

interface MeasureGeo { x: number; y: number; w: number; h: number; entries: { frac: number; x: number }[] }

/** OSMD units → CSS pixels at zoom 1. */
const UNIT = 10;

/**
 * The engraved score inside the player: a cursor follows the song time, notes turn
 * green/red as you play them, tap a bar to go there, double-tap to loop it.
 */
export function EngravedScore({ song, engine, xml, onSeekBar, onLoopBar }: {
  song: Song;
  engine: PracticeEngine;
  xml: string;
  onSeekBar: (bar: number) => void;
  onLoopBar: (bar: number) => void;
}) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const loopBox = useRef<HTMLDivElement>(null);
  const geo = useRef<{ measures: MeasureGeo[]; heads: Element[][]; zoom: number } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  // Load and render; re-render (and re-measure) when the width changes.
  useEffect(() => {
    let live = true;
    let ro: ResizeObserver | null = null;
    let osmd: { load(x: string): Promise<unknown>; render(): void; clear(): void; zoom: number; GraphicSheet: { MeasureList: GMeasure[][] } } | null = null;
    const build = () => {
      if (!osmd || !host.current) return;
      const w = host.current.clientWidth;
      osmd.zoom = w < 500 ? 0.7 : w < 900 ? 0.85 : 1;
      osmd.render();
      geo.current = measure(osmd.GraphicSheet.MeasureList, song, osmd.zoom);
      lastResults = null;
    };
    let lastWidth = 0;
    let lastResults: Uint8Array | null = null;
    void (async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
        if (!live || !host.current) return;
        const o = new OpenSheetMusicDisplay(host.current, {
          autoResize: false, backend: 'svg', drawTitle: false, drawComposer: false, drawPartNames: false,
          drawCredits: false, followCursor: false,
        });
        await o.load(xml);
        if (!live) return;
        osmd = o as unknown as typeof osmd;
        build();
        lastWidth = host.current.clientWidth;
        setState('ready');
        ro = new ResizeObserver(() => {
          const w = host.current?.clientWidth ?? 0;
          if (w && Math.abs(w - lastWidth) > 24) { lastWidth = w; build(); }
        });
        ro.observe(host.current);
      } catch (e) {
        console.error(e);
        if (live) setState('error');
      }
    })();

    // Animation: cursor, auto-scroll, note colours, loop shading.
    let raf = 0;
    let lastY = -1;
    let loopKey = '';
    const colors = () => {
      const cs = getComputedStyle(document.documentElement);
      return { ok: cs.getPropertyValue('--ok').trim() || '#16a34a', bad: cs.getPropertyValue('--bad').trim() || '#dc2626', warn: cs.getPropertyValue('--warn').trim() || '#c4920f' };
    };
    let palette = colors();
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const g = geo.current;
      const c = cursor.current;
      if (!g || !c || !g.measures.length) return;
      const time = Math.max(0, engine.time);
      const b = Math.min(barAt(song, time), g.measures.length - 1);
      const m = g.measures[b];
      const start = song.bars[b];
      const len = (song.bars[b + 1] ?? song.duration) - start;
      const frac = len > 0 ? Math.min(1, Math.max(0, (time - start) / len)) : 0;
      const x = cursorX(m, frac);
      c.style.transform = `translate(${x}px, ${m.y}px)`;
      c.style.height = `${m.h}px`;
      // Keep the current line of music in view (only when it changes, so the user can scroll freely).
      const sc = scroller.current;
      if (sc && m.y !== lastY) {
        lastY = m.y;
        const top = m.y - sc.clientHeight * 0.2;
        if (m.y < sc.scrollTop || m.y + m.h > sc.scrollTop + sc.clientHeight) sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
      // Hit / miss colours (only for notes whose result changed).
      const res = engine.results;
      if (!lastResults || lastResults.length !== res.length) {
        palette = colors();
        lastResults = new Uint8Array(res.length).fill(255);
      }
      for (let i = 0; i < res.length; i++) {
        if (res[i] === lastResults[i]) continue;
        lastResults[i] = res[i];
        const col = res[i] === R.Hit ? palette.ok : res[i] === R.Missed ? palette.bad : res[i] === R.Late ? palette.warn : '';
        for (const el of g.heads[i] ?? []) paint(el, col);
      }
      // Loop shading over the looped bars.
      const lb = loopBox.current;
      const loop = engine.opts.loop;
      const key = loop ? `${loop.start}-${loop.end}-${g.zoom}-${g.measures.length}` : '';
      if (lb && key !== loopKey) {
        loopKey = key;
        lb.innerHTML = '';
        if (loop) {
          for (let k = loop.start; k < Math.min(loop.end, g.measures.length); k++) {
            const r = g.measures[k];
            const d = document.createElement('div');
            d.className = 'escore-loop';
            d.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
            lb.appendChild(d);
          }
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { live = false; cancelAnimationFrame(raf); ro?.disconnect(); osmd?.clear(); geo.current = null; };
  }, [xml, song, engine]);

  const barFromEvent = (e: React.MouseEvent) => {
    const g = geo.current;
    const h = host.current;
    if (!g || !h) return -1;
    const r = h.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return g.measures.findIndex((m) => x >= m.x && x <= m.x + m.w && y >= m.y - 20 && y <= m.y + m.h + 20);
  };

  return (
    <div className="escore" ref={scroller}>
      {state === 'loading' && <p className="muted escore-msg">{t('loading')}</p>}
      {state === 'error' && <p className="escore-msg">{t('scoreError')}</p>}
      <div className="escore-page"
        onClick={(e) => { const b = barFromEvent(e); if (b >= 0) onSeekBar(b); }}
        onDoubleClick={(e) => { const b = barFromEvent(e); if (b >= 0) onLoopBar(b); }}>
        <div ref={host} />
        <div ref={loopBox} className="escore-layer" />
        <div ref={cursor} className="escore-cursor" style={{ display: state === 'ready' ? undefined : 'none' }} />
      </div>
    </div>
  );
}

function paint(el: Element, color: string) {
  const parts = el.tagName.toLowerCase() === 'path' ? [el] : Array.from(el.querySelectorAll('path'));
  for (const p of parts as SVGElement[]) {
    p.style.fill = color;
    p.style.stroke = color;
  }
}

function cursorX(m: MeasureGeo, frac: number): number {
  const e = m.entries;
  if (!e.length) return m.x + frac * m.w;
  if (frac <= e[0].frac) {
    const x0 = m.x + Math.min(12, m.w * 0.1);
    return e[0].frac > 0 ? x0 + (e[0].x - x0) * (frac / e[0].frac) : e[0].x;
  }
  for (let k = 0; k < e.length - 1; k++) {
    if (frac < e[k + 1].frac) return e[k].x + (e[k + 1].x - e[k].x) * ((frac - e[k].frac) / (e[k + 1].frac - e[k].frac));
  }
  const last = e[e.length - 1];
  const end = m.x + m.w - 6;
  return last.frac < 1 ? last.x + (end - last.x) * ((frac - last.frac) / (1 - last.frac)) : last.x;
}

/** Pixel geometry of every bar (all staves) and the noteheads of every song note. */
export function measure(list: GMeasure[][], song: Song, zoom: number) {
  const s = UNIT * zoom;
  const measures: MeasureGeo[] = [];
  const byKey = new Map<string, { frac: number; heads: Element[] }[]>();
  list.forEach((staves, mi) => {
    const real = staves.filter(Boolean);
    if (!real.length) return;
    const top = real[0].PositionAndShape;
    const bottom = real[real.length - 1].PositionAndShape;
    const dur = real[0].parentSourceMeasure.Duration.RealValue || 1;
    const xs = new Map<number, number>();
    for (const gm of real) {
      for (const se of gm.staffEntries) {
        const frac = se.relInMeasureTimestamp.RealValue / dur;
        const x = se.PositionAndShape.AbsolutePosition.x * s;
        const k = Math.round(frac * 960);
        xs.set(k, Math.min(xs.get(k) ?? Infinity, x));
        for (const ve of se.graphicalVoiceEntries) {
          for (const gn of ve.notes) {
            const n = gn.sourceNote;
            if (n.isRest()) continue;
            const key = `${mi}:${n.halfTone + 12}`;
            const heads = gn.getNoteheadSVGs?.() ?? [];
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key)!.push({ frac, heads });
          }
        }
      }
    }
    measures[mi] = {
      x: top.AbsolutePosition.x * s,
      y: top.AbsolutePosition.y * s,
      w: top.Size.width * s,
      h: (bottom.AbsolutePosition.y + bottom.Size.height - top.AbsolutePosition.y) * s,
      entries: [...xs.entries()].sort((a, b) => a[0] - b[0]).map(([k, x]) => ({ frac: k / 960, x })),
    };
  });
  const heads = song.notes.map((n) => {
    const b = barAt(song, n.time);
    const start = song.bars[b];
    const len = (song.bars[b + 1] ?? song.duration) - start;
    const frac = len > 0 ? (n.time - start) / len : 0;
    const cands = byKey.get(`${b}:${n.pitch}`);
    if (!cands) return [];
    let best: { frac: number; heads: Element[] } | null = null;
    for (const c of cands) if (!best || Math.abs(c.frac - frac) < Math.abs(best.frac - frac)) best = c;
    return best && Math.abs(best.frac - frac) < 0.1 ? best.heads : [];
  });
  return { measures, heads, zoom };
}
