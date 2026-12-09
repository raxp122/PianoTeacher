import { useEffect, useMemo, useRef, useState } from 'react';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import type { Take } from '../practice/engine';
import type { Song } from '../songs/types';
import { settings } from '../state/settings';

/** Timing error (real ms) still drawn as "in time". */
const ON_TIME_MS = 60;
const PX_PER_SEC = 90;
const ROW = 7;
const TOP = 18;

type Kind = 'ok' | 'early' | 'late' | 'missed';

interface Played { pitch: number; x0: number; x1: number; kind: Kind; off: number | null; held: number | null; hand: 'L' | 'R'; vel: number; when: number; dur: number }

/**
 * What you played over what the song asks: a piano roll with the score notes
 * outlined and your notes filled (green in time, amber early/late with an
 * arrow, red outline = missed, × = wrong key in that bar). Rhythm runs can be
 * replayed next to the original.
 */
export function TakeView({ song, take, hands, speed, mode, onClose }: {
  song: Song; take: Take; hands: 'both' | 'L' | 'R'; speed: number; mode: 'wait' | 'rhythm'; onClose: () => void;
}) {
  const t = useT();
  const s = settings.use();
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((x) => window.clearTimeout(x)); synth.allOff(); }, []);

  const active = useMemo(() => song.notes.map((n, i) => ({ n, i })).filter(({ n }) => hands === 'both' || n.hand === hands), [song, hands]);
  const hitBy = useMemo(() => new Map(take.hits.map((h) => [h.i, h])), [take]);
  const lo = Math.min(...active.map(({ n }) => n.pitch), ...take.wrong.map((w) => w.pitch)) - 1;
  const hi = Math.max(...active.map(({ n }) => n.pitch), ...take.wrong.map((w) => w.pitch)) + 1;
  const y = (p: number) => TOP + (hi - p) * ROW;
  const width = Math.max(320, song.duration * PX_PER_SEC + 20);
  const height = TOP + (hi - lo + 1) * ROW + 6;

  const played: Played[] = useMemo(() => active.flatMap(({ n, i }): Played[] => {
    const h = hitBy.get(i);
    if (!h) return [{ pitch: n.pitch, x0: n.time, x1: n.time + n.duration, kind: 'missed' as Kind, off: null, held: null, hand: n.hand, vel: n.velocity, when: n.time, dur: n.duration }];
    const off = h.offMs;
    const start = off !== null ? n.time + (off / 1000) * speed : n.time;
    const heldSong = h.end !== null ? Math.max(0.04, h.end - h.at) : n.duration;
    const kind: Kind = off === null || Math.abs(off) <= ON_TIME_MS ? 'ok' : off < 0 ? 'early' : 'late';
    return [{ pitch: n.pitch, x0: start, x1: start + heldSong, kind, off, held: h.end !== null ? heldSong / n.duration : null, hand: n.hand, vel: h.vel ?? n.velocity, when: start, dur: heldSong }];
  }), [active, hitBy, speed]);

  // Wrong keys: spread across their bar.
  const wrongs = useMemo(() => {
    const perBar = new Map<number, number>();
    return take.wrong.map((w) => {
      const k = perBar.get(w.bar) ?? 0;
      perBar.set(w.bar, k + 1);
      const b0 = song.bars[w.bar] ?? 0;
      const b1 = song.bars[w.bar + 1] ?? song.duration;
      return { pitch: w.pitch, x: b0 + ((k * 0.17 + 0.1) % 0.9) * (b1 - b0), bar: w.bar };
    });
  }, [take, song]);

  const names = s.naming === 'solfege' ? ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'] : ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const nn = (p: number) => names[p % 12] + (Math.floor(p / 12) - 1);
  const describe = (p: Played) => {
    if (p.kind === 'missed') return `${nn(p.pitch)} · ${t('takeMissed')}`;
    const parts = [nn(p.pitch)];
    if (p.off !== null) parts.push(Math.abs(p.off) <= ON_TIME_MS ? t('takeOnTime') : `${p.off > 0 ? '+' : '−'}${Math.round(Math.abs(p.off))} ms ${p.off > 0 ? t('takeLate') : t('takeEarly')}`);
    if (p.held !== null) parts.push(`${t('takeHeld')} ${Math.round(Math.min(p.held, 2) * 100)}%`);
    return parts.join(' · ');
  };

  const play = (which: 'mine' | 'orig') => {
    timers.current.forEach((x) => window.clearTimeout(x));
    timers.current = [];
    synth.allOff();
    synth.unlock();
    const notes = which === 'orig'
      ? active.map(({ n }) => ({ pitch: n.pitch, when: n.time, dur: n.duration, vel: n.velocity }))
      : played.filter((p) => p.kind !== 'missed').map((p) => ({ pitch: p.pitch, when: p.when, dur: p.dur, vel: p.vel }));
    const t0 = Math.min(...notes.map((n) => n.when), 0);
    for (const n of notes) synth.playHeld(n.pitch, n.vel, n.dur / speed, `take:${which}:${n.pitch}:${n.when}`, (n.when - t0) / speed + 0.05);
  };

  const legend: [Kind | 'wrong', string][] = [['ok', t('takeOnTime')], ['early', t('takeEarlyLate')], ['missed', t('takeMissed')], ['wrong', t('takeWrong')]];
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal take-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h3 style={{ margin: 0, flex: 1 }}>{t('takeTitle')}</h3>
          <button className="btn ghost icon" onClick={onClose} aria-label={t('close')}>×</button>
        </div>
        <p className="muted small" style={{ margin: '4px 0 8px' }}>{mode === 'rhythm' ? t('takeSubRhythm') : t('takeSubWait')}</p>
        <div className="take-legend small">
          {legend.map(([k, label]) => (
            <span key={k}><svg width="22" height="10" aria-hidden><LegendMark kind={k} /></svg>{label}</span>
          ))}
        </div>
        <div className="take-scroll" onMouseLeave={() => setTip(null)}>
          <svg width={width} height={height} role="img" aria-label={t('takeTitle')}>
            <rect x={0} y={0} width={width} height={height} fill="var(--stage-bg)" />
            {song.bars.map((b, i) => (
              <g key={i}>
                <line x1={b * PX_PER_SEC + 10} x2={b * PX_PER_SEC + 10} y1={TOP - 4} y2={height} stroke="var(--stage-line)" strokeWidth={1} />
                <text x={b * PX_PER_SEC + 13} y={11} fontSize={10} fill="var(--muted)">{i + 1}</text>
              </g>
            ))}
            {/* Score notes, outlined. */}
            {active.map(({ n, i }) => (
              <rect key={`s${i}`} x={n.time * PX_PER_SEC + 10} y={y(n.pitch) - ROW / 2 + 0.5} width={Math.max(3, n.duration * PX_PER_SEC - 2)} height={ROW - 1} rx={2}
                fill="none" stroke="var(--muted)" strokeOpacity={0.55} strokeWidth={1} />
            ))}
            {/* Your notes. */}
            {played.map((p, k) => {
              const x = p.x0 * PX_PER_SEC + 10;
              const w = Math.max(3, (p.x1 - p.x0) * PX_PER_SEC - 2);
              const yy = y(p.pitch) - ROW / 2 + 1.5;
              const show = (e: React.PointerEvent) => setTip({ x: e.nativeEvent.offsetX, y: yy, text: describe(p) });
              if (p.kind === 'missed') return <rect key={k} x={x} y={yy - 1} width={w} height={ROW - 1} rx={2} fill="none" stroke="var(--bad)" strokeWidth={2} onPointerEnter={show} onPointerDown={show} />;
              const color = p.kind === 'ok' ? 'var(--ok)' : 'var(--warn)';
              return (
                <g key={k} onPointerEnter={show} onPointerDown={show}>
                  <rect x={x} y={yy} width={w} height={ROW - 3} rx={2} fill={color} />
                  {p.kind !== 'ok' && <text x={p.kind === 'late' ? x - 8 : x + w + 1} y={yy + ROW - 3} fontSize={8} fill="var(--warn)">{p.kind === 'late' ? '→' : '←'}</text>}
                  <rect x={x - 2} y={yy - 3} width={w + 4} height={ROW + 3} fill="transparent" />
                </g>
              );
            })}
            {wrongs.map((w, k) => (
              <text key={`w${k}`} x={w.x * PX_PER_SEC + 10} y={y(w.pitch) + 3.5} fontSize={10} fontWeight={700} fill="var(--bad)" textAnchor="middle"
                onPointerEnter={(e) => setTip({ x: e.nativeEvent.offsetX, y: y(w.pitch), text: `${nn(w.pitch)} · ${t('takeWrong')} (${t('bar').toLowerCase()} ${w.bar + 1})` })}>×</text>
            ))}
          </svg>
          {tip && <div className="take-tip small" style={{ left: tip.x + 8, top: tip.y + 10 }}>{tip.text}</div>}
        </div>
        {mode === 'rhythm' && (
          <div className="modal-actions">
            <button className="btn" onClick={() => play('orig')}>▶ {t('takePlayOriginal')}</button>
            <button className="btn primary" onClick={() => play('mine')}>▶ {t('takePlayMine')}</button>
          </div>
        )}
      </div>
    </div>
  );
}

function LegendMark({ kind }: { kind: Kind | 'wrong' }) {
  if (kind === 'missed') return <rect x={2} y={2} width={16} height={6} rx={2} fill="none" stroke="var(--bad)" strokeWidth={2} />;
  if (kind === 'wrong') return <text x={10} y={9} fontSize={11} fontWeight={700} fill="var(--bad)" textAnchor="middle">×</text>;
  return (
    <>
      <rect x={2} y={2} width={14} height={6} rx={2} fill={kind === 'ok' ? 'var(--ok)' : 'var(--warn)'} />
      {kind !== 'ok' && <text x={17} y={9} fontSize={8} fill="var(--warn)">←</text>}
    </>
  );
}
