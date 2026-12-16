import { useEffect, useMemo, useState } from 'react';
import { useT, type TKey } from '../i18n';
import { activity, dayGoal, dayKey, goalMet, weekOf } from '../state/activity';
import { todayPrefs } from '../state/goal';
import { shelfOf, useImportedSongs } from '../state/library';
import { feats, milestoneProgress, reachedTiers, FAMILIES, type Family, type MilestoneInput } from '../state/milestones';
import { songStats } from '../state/practice';
import { settings } from '../state/settings';
import { parseSightId } from '../songs/sight';
import { parseTechId } from '../songs/technique';

const isSong = (id: string) => !parseSightId(id) && !parseTechId(id);

function useMilestoneInput(): MilestoneInput {
  const { days } = activity.use();
  const ss = songStats.use();
  const f = feats.use();
  const { minutes } = todayPrefs.use();
  const imported = useImportedSongs();
  const learned = imported ? imported.filter((s) => shelfOf(s) === 'learned').length : null;
  return useMemo(() => ({ days, songStats: ss, isSong, bothHands: f.bothHands, reviews: f.reviews, learned, goalMinutes: minutes }),
    [days, ss, f.bothHands, f.reviews, learned, minutes]);
}

const NAME: Record<Family, TKey> = {
  songs: 'msSongs', twoHands: 'msTwoHands', threeStars: 'msThreeStars', learned: 'msLearned', streak: 'msStreak',
  goalDays: 'msGoalDays', hours: 'msHours', notes: 'msNotes', reviews: 'msReviews',
};
const HELP: Record<Family, TKey> = {
  songs: 'msSongsHelp', twoHands: 'msTwoHandsHelp', threeStars: 'msThreeStarsHelp', learned: 'msLearnedHelp', streak: 'msStreakHelp',
  goalDays: 'msGoalDaysHelp', hours: 'msHoursHelp', notes: 'msNotesHelp', reviews: 'msReviewsHelp',
};

/** Milestone tiles: each family shows the tier reached and how far the next one is. */
export function MilestoneGrid() {
  const t = useT();
  const { lang } = settings.use();
  const rows = milestoneProgress(useMilestoneInput());
  const fmt = (n: number) => n.toLocaleString(lang);
  return (
    <div className="ms-grid">
      {rows.map((r) => {
        const pct = r.next ? Math.min(100, Math.round((r.value / r.next) * 100)) : 100;
        return (
          <div key={r.id} className={`ms-tile${r.reached ? ' on' : ''}`} title={t(HELP[r.id])}>
            <div className="ms-head"><span className="ms-icon" aria-hidden>{r.icon}</span><b>{t(NAME[r.id])}</b></div>
            <div className="ms-tiers" aria-label={t(HELP[r.id])}>
              {r.tiers.map((x) => <span key={x} className={r.value >= x ? 'got' : ''}>{fmt(x)}</span>)}
            </div>
            <div className="goal-bar"><i style={{ width: `${pct}%` }} /></div>
            <small className="muted">{r.next ? `${fmt(r.value)} / ${fmt(r.next)}` : t('msAllDone')}</small>
          </div>
        );
      })}
    </div>
  );
}

/** Announces a milestone the moment it's reached (anywhere in the app). */
export function MilestoneToast() {
  const t = useT();
  const { lang } = settings.use();
  const input = useMilestoneInput();
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const reached = reachedTiers(input);
    const f = feats.get();
    if (!f.init) {
      // First run: what's already done is not news. Wait for the library so shelves count too.
      if (input.learned !== null) feats.set({ seen: reached, init: true });
      return;
    }
    const fresh = reached.filter((id) => !f.seen.includes(id));
    if (!fresh.length) return;
    feats.set({ seen: [...f.seen, ...fresh] });
    setShown(fresh[fresh.length - 1]);
  }, [input]);
  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(() => setShown(null), 6000);
    return () => window.clearTimeout(id);
  }, [shown]);
  if (!shown) return null;
  const [fam, tier] = shown.split(':') as [Family, string];
  const icon = FAMILIES.find((x) => x.id === fam)?.icon ?? '🏆';
  return (
    <div className="ms-toast" role="status" onClick={() => setShown(null)}>
      <span className="ms-icon" aria-hidden>{icon}</span>
      <div><small>{t('msReached')}</small><b>{t(NAME[fam])}: {Number(tier).toLocaleString(lang)}</b></div>
    </div>
  );
}

/** This week, Monday to Sunday: how much of the daily goal each day reached. */
export function WeekStrip() {
  const t = useT();
  const { lang } = settings.use();
  const { days } = activity.use();
  const { minutes } = todayPrefs.use();
  const today = dayKey();
  const week = weekOf(today);
  const met = week.filter((k) => goalMet(days[k], minutes)).length;
  return (
    <div className="week-strip">
      <div className="week-days">
        {week.map((k) => {
          const d = days[k];
          const frac = Math.min(1, (d?.sec ?? 0) / (dayGoal(d, minutes) * 60));
          const ok = frac >= 1;
          const label = new Date(k + 'T12:00').toLocaleDateString(lang, { weekday: 'narrow' });
          return (
            <div key={k} className={`week-day${k === today ? ' today' : ''}${k > today ? ' future' : ''}`}
              title={`${k}: ${Math.floor((d?.sec ?? 0) / 60)}/${dayGoal(d, minutes)} min`}>
              <span className={`ring${ok ? ' ok' : ''}`} style={{ ['--p' as string]: `${Math.round(frac * 100)}%` }}>{ok ? '✓' : ''}</span>
              <small>{label}</small>
            </div>
          );
        })}
      </div>
      <small className="muted">{t('weekGoal').replace('{n}', String(met))}</small>
    </div>
  );
}
