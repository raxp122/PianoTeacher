import { useState } from 'react';
import { useT } from '../i18n';
import type { RunPoint } from '../state/practice';
import { settings } from '../state/settings';

/**
 * Accuracy of each full run of a song, oldest → newest (one series, so no
 * legend). Hover / tap a point for date, accuracy, speed and mode.
 * `compact` draws a sparkline without axes or hover (lists).
 */
export function ProgressChart({ runs, compact = false }: { runs: RunPoint[]; compact?: boolean }) {
  const t = useT();
  const { lang } = settings.use();
  const [hover, setHover] = useState<number | null>(null);
  if (runs.length < 2) return null;
  const W = compact ? 90 : 320;
  const H = compact ? 24 : 120;
  const padL = compact ? 2 : 30;
  const padR = compact ? 2 : 8;
  const padT = compact ? 3 : 10;
  const padB = compact ? 3 : 18;
  const x = (i: number) => padL + (i / (runs.length - 1)) * (W - padL - padR);
  const y = (a: number) => padT + (1 - a) * (H - padT - padB);
  const path = runs.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.a).toFixed(1)}`).join(' ');
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' });
  if (compact) {
    return (
      <svg width={W} height={H} aria-label={`${t('progressCurve')}: ${runs.map((r) => Math.round(r.a * 100)).join(', ')}%`} role="img">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(runs.length - 1)} cy={y(runs[runs.length - 1].a)} r={2.5} fill="var(--accent)" />
      </svg>
    );
  }
  const h = hover !== null ? runs[hover] : null;
  return (
    <div className="progress-chart">
      <div className="small muted">{t('progressCurve')}</div>
      <div style={{ position: 'relative' }}>
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('progressCurve')}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - padL) / (W - padL - padR)) * (runs.length - 1));
            setHover(Math.max(0, Math.min(runs.length - 1, i)));
          }}>
          {[0, 0.5, 1].map((g) => (
            <g key={g}>
              <line x1={padL} x2={W - padR} y1={y(g)} y2={y(g)} stroke="var(--border)" strokeWidth={1} />
              <text x={padL - 4} y={y(g) + 3} fontSize={9} textAnchor="end" fill="var(--muted)">{g * 100}%</text>
            </g>
          ))}
          <text x={padL} y={H - 4} fontSize={9} fill="var(--muted)">{fmt(runs[0].t)}</text>
          <text x={W - padR} y={H - 4} fontSize={9} textAnchor="end" fill="var(--muted)">{fmt(runs[runs.length - 1].t)}</text>
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="var(--muted)" strokeWidth={1} strokeDasharray="3 3" />}
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {runs.map((r, i) => (
            <circle key={i} cx={x(i)} cy={y(r.a)} r={hover === i ? 5 : 3.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
          ))}
        </svg>
        {h && (
          <div className="chart-tip small" style={{ left: `${(x(hover!) / W) * 100}%` }}>
            <b>{Math.round(h.a * 100)}%</b> · {t('speed')} {Math.round(h.s * 100)}%<br />
            <span className="muted">{fmt(h.t)} · {h.m === 'r' ? t('modeRhythm') : t('modeWait')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
