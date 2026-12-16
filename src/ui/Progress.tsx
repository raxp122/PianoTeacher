import { ProgressChart } from './ProgressChart';
import { songHistory } from '../state/practice';
import { useT } from '../i18n';
import { builtinSongs } from '../songs/library';
import { parseTechId, techTitle } from '../songs/technique';
import { MilestoneGrid, WeekStrip } from './Milestones';
import { activity, addDays, bestStreak, dayKey, stars, streak } from '../state/activity';
import { useImportedSongs } from '../state/library';
import { songStats } from '../state/practice';
import { settings } from '../state/settings';
import type { CardStat } from '../theory/reading';
import { readingStore } from './ReadingTrainer';
import { theoryStore } from './TheoryTrainer';

const fmtMin = (sec: number) => (sec < 3600 ? `${Math.round(sec / 60)} min` : `${(sec / 3600).toFixed(1)} h`);

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => <i key={i} className={i <= n ? 'on' : ''}>★</i>)}
    </span>
  );
}

export function Progress({ open }: { open: (id: string) => void }) {
  const t = useT();
  const { lang, naming } = settings.use();
  const { days } = activity.use();
  const ss = songStats.use();
  const imported = useImportedSongs() ?? [];
  const rd = readingStore.use().stats;
  const th = theoryStore.use().stats;

  const today = dayKey();
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const max = Math.max(60, ...last14.map((k) => days[k]?.sec ?? 0));
  const totalSec = Object.values(days).reduce((a, d) => a + d.sec, 0);
  const weekSec = last14.slice(7).reduce((a, k) => a + (days[k]?.sec ?? 0), 0);
  const totalNotes = Object.values(days).reduce((a, d) => a + d.notes, 0);

  const titleOf = (id: string) => {
    const b = builtinSongs().find((s) => s.id === id);
    if (b) { const p = b.title.split(' / '); return p.length === 2 ? (lang === 'it' ? p[0] : p[1]) : b.title; }
    const tp = parseTechId(id);
    if (tp) return techTitle(tp, lang, naming);
    return imported.find((s) => s.id === id)?.title ?? id;
  };
  const hist = songHistory.use();
  const songRows = Object.entries(ss)
    .filter(([id]) => builtinSongs().some((s) => s.id === id) || imported.some((s) => s.id === id) || !!parseTechId(id))
    .sort((a, b) => b[1].lastPlayed - a[1].lastPlayed);

  const known = (stats: Record<string, CardStat>) => Object.values(stats).filter((c) => c.box >= 4).length;
  const weekday = (k: string) => new Date(k + 'T12:00').toLocaleDateString(lang, { weekday: 'narrow' });

  return (
    <div className="container">
      <h1>{t('progressTitle')}</h1>

      <div className="stat-tiles">
        <div className="tile"><b>🔥 {streak(days)}</b><span>{t('streak')}</span></div>
        <div className="tile"><b>{fmtMin(days[today]?.sec ?? 0)}</b><span>{t('today')}</span></div>
        <div className="tile"><b>{fmtMin(weekSec)}</b><span>{t('last7')}</span></div>
        <div className="tile"><b>{fmtMin(totalSec)}</b><span>{t('total')} · {totalNotes.toLocaleString()} {t('notes')}</span></div>
      </div>
      <p className="muted small">{t('bestStreak')}: <b>{bestStreak(days)}</b> · {t('streakHelp')}</p>

      <WeekStrip />

      <h2>{t('milestones')}</h2>
      <MilestoneGrid />

      <h2>{t('last14')}</h2>
      <div className="bars" role="img" aria-label={t('last14')}>
        {last14.map((k) => {
          const sec = days[k]?.sec ?? 0;
          return (
            <div key={k} className="bar-col" title={`${k}: ${fmtMin(sec)}`}>
              <div className="bar" style={{ height: `${Math.max(2, (sec / max) * 100)}%`, opacity: sec >= 60 ? 1 : 0.35 }} />
              <span className={k === today ? 'today' : ''}>{weekday(k)}</span>
            </div>
          );
        })}
      </div>

      <h2>{t('navExercises')}</h2>
      <div className="stat-tiles">
        <div className="tile"><b>{known(rd)}</b><span>{t('readingKnown')}</span></div>
        <div className="tile"><b>{known(th)}</b><span>{t('theoryKnown')}</span></div>
      </div>

      <h2>{t('libraryTitle')}</h2>
      {songRows.length === 0 && <p className="muted small">{t('noSongStats')}</p>}
      {songRows.length > 0 && (
        <div className="card">
          {songRows.map(([id, st]) => (
            <div key={id} className="row result-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => open(id)}>
              <div className="label">
                <div className="result-name">{titleOf(id)}</div>
                <small>{st.plays} {t('runs')} · {fmtMin(st.practiceSec)} · {t('best')} {Math.round(st.bestAccuracy * 100)}%{st.bestSpeed ? ` @ ${Math.round(st.bestSpeed * 100)}%` : ''}</small>
              </div>
              <ProgressChart runs={hist[id] ?? []} compact />
              <Stars n={stars(st.bestAccuracy)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
