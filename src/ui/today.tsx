import { useEffect, useState, useSyncExternalStore } from 'react';
import { useT } from '../i18n';
import { allSteps } from '../path/curriculum';
import { pathProgress, stepUnlocked } from '../path/progress';
import { dueCards } from '../practice/review';
import { planToday, type TodayItem } from '../practice/today';
import { estimateKey } from '../songs/key';
import { techId } from '../songs/technique';
import { activity, dayKey } from '../state/activity';
import { loadSong, shelfOf, useImportedSongs, type StoredSong } from '../state/library';
import { songStats } from '../state/practice';
import { reviewStore, setActiveReview } from '../state/review';
import { settings } from '../state/settings';
import { endPathFlow, launchStep } from './pathFlow';
import { Seg } from './controls';
import { openNewSight } from './SightPage';

export { todayPrefs } from '../state/goal';
import { todayPrefs } from '../state/goal';
import { WeekStrip } from './Milestones';

/* ---------- running session (per tab) ---------- */

interface Session { items: TodayItem[]; idx: number; itemStart: number }
const KEY = 'pt.todaySession';
const listeners = new Set<() => void>();
let session: Session | null = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; } })();

function save(s: Session | null) {
  session = s;
  try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}

export function useTodaySession(): Session | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => session);
}

const go = (r: string) => { location.hash = `#/${r}`; };

function launch(item: TodayItem) {
  if (item.kind !== 'path') endPathFlow();
  setActiveReview(null);
  if (item.kind === 'warmup' || item.kind === 'song') go(`play/${encodeURIComponent(item.songId)}`);
  else if (item.kind === 'review') { setActiveReview(item.cardId); go(`play/${encodeURIComponent(item.songId)}`); }
  else if (item.kind === 'path') { const st = allSteps().find((s) => s.id === item.stepId); if (st) launchStep(st, go); }
  else if (item.kind === 'ear') go('exercises/dictation');
  else openNewSight(go);
}

export function startToday(items: TodayItem[]) {
  save({ items, idx: 0, itemStart: Date.now() });
  launch(items[0]);
}

export function nextToday() {
  if (!session) return;
  const idx = session.idx + 1;
  if (idx >= session.items.length) {
    save(null);
    todayPrefs.set({ lastDone: dayKey() });
    go('today');
    return;
  }
  save({ ...session, idx, itemStart: Date.now() });
  launch(session.items[idx]);
}

export function endToday() { save(null); }

/* ---------- plan ---------- */

const bars = (a: number, b: number) => (b - a > 1 ? `${a + 1}–${b}` : `${a + 1}`);
const title = (t: string, lang: 'it' | 'en') => { const p = t.split(' / '); return p.length === 2 ? (lang === 'it' ? p[0] : p[1]) : t; };

/** The song you're working on: last played among "Learning", else the newest one. */
function currentSong(imported: StoredSong[]): StoredSong | null {
  const stats = songStats.get();
  const learning = imported.filter((s) => shelfOf(s) === 'learning');
  return learning.sort((a, b) => (stats[b.id]?.lastPlayed ?? 0) - (stats[a.id]?.lastPlayed ?? 0) || b.addedAt - a.addedAt)[0] ?? null;
}

async function buildPlan(minutes: number, imported: StoredSong[], lang: 'it' | 'en'): Promise<TodayItem[]> {
  const cur = currentSong(imported);
  const song = cur ? await loadSong(cur.id) : null;
  const key = song ? estimateKey(song) : { root: 0, minor: false };
  const done = pathProgress.get().done;
  const step = allSteps().find((s) => !done[s.id] && stepUnlocked(s, done)) ?? null;
  return planToday({
    minutes,
    warmupId: techId({ type: key.minor ? 'harmonic-minor' : 'major', root: key.root, octaves: 1, sub: 1, bpm: 70 }),
    review: dueCards(reviewStore.get().cards, Date.now()).map((c) => ({ cardId: c.id, songId: c.songId, label: `${title(c.title, lang)} · ${bars(c.start, c.end)}` })),
    song: cur ? { id: cur.id, label: cur.title } : null,
    pathStepId: step?.id ?? null,
  });
}

function useItemLabel() {
  const t = useT();
  return (it: TodayItem) => {
    switch (it.kind) {
      case 'warmup': return t('todayWarmup');
      case 'review': return `${t('reviewTitle')}: ${it.label}`;
      case 'song': return `${t('todaySong')}: ${it.label}`;
      case 'path': return t('todayPath');
      case 'ear': return t('exDictation');
      default: return t('exSight');
    }
  };
}

/* ---------- page ---------- */

export function TodayPage() {
  const t = useT();
  const s = settings.use();
  const prefs = todayPrefs.use();
  const imported = useImportedSongs();
  const { days } = activity.use();
  const [plan, setPlan] = useState<TodayItem[] | null>(null);
  const label = useItemLabel();
  useEffect(() => {
    if (!imported) return;
    let alive = true;
    void buildPlan(prefs.minutes, imported, s.lang).then((p) => alive && setPlan(p));
    return () => { alive = false; };
  }, [imported, prefs.minutes, s.lang]);
  const playedMin = Math.floor((days[dayKey()]?.sec ?? 0) / 60);
  const doneToday = prefs.lastDone === dayKey();
  return (
    <div className="container">
      <h1>{t('todayTitle')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('todaySub')}</p>
      <TodayGoal minutes={prefs.minutes} played={playedMin} />
      <WeekStrip />
      {doneToday && <div className="notice" style={{ margin: '12px 0' }}>🎉 {t('todayDone').replace('{n}', String(playedMin))}</div>}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="row">
          <span className="label">{t('todayHowLong')}<small>{t('todayGoalHelp')}</small></span>
          <Seg value={prefs.minutes} onChange={(v) => todayPrefs.set({ minutes: v })} options={[[10, '10 min'], [20, '20 min'], [30, '30 min']]} />
        </div>
        <ol className="today-list">
          {plan?.map((it, i) => <li key={i}><span>{label(it)}</span><span className="muted small">{it.minutes} min</span></li>)}
        </ol>
      </div>
      <div style={{ margin: '14px 0' }}>
        <button className="btn primary" disabled={!plan} onClick={() => plan && startToday(plan)}>▶ {t('todayStart')}</button>
      </div>
    </div>
  );
}

/** Progress towards the daily minutes. */
export function TodayGoal({ minutes, played }: { minutes: number; played: number }) {
  const t = useT();
  const pct = Math.min(100, Math.round((played / minutes) * 100));
  return (
    <div className="today-goal" aria-label={`${played}/${minutes} min`}>
      <div className="small"><b>{t('todayGoal')}</b> {played}/{minutes} min</div>
      <div className="goal-bar"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** Library entry point. */
export function TodayCard() {
  const t = useT();
  const prefs = todayPrefs.use();
  const { days } = activity.use();
  const played = Math.floor((days[dayKey()]?.sec ?? 0) / 60);
  return (
    <section className="card today-card" role="button" tabIndex={0} onClick={() => go('today')} onKeyDown={(e) => e.key === 'Enter' && go('today')}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="song-title">{t('todayTitle')}</div>
        <TodayGoal minutes={prefs.minutes} played={played} />
      </div>
      <span className="btn primary small">▶ {t('todayStart')}</span>
    </section>
  );
}

/** Bar shown during a session: what you're doing and the button to move on. */
export function TodayBar() {
  const t = useT();
  const s = useTodaySession();
  const label = useItemLabel();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!s) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [s]);
  if (!s) return null;
  const it = s.items[s.idx];
  const el = Math.max(0, Math.floor((now - s.itemStart) / 1000));
  const over = el >= it.minutes * 60;
  const mmss = `${Math.floor(el / 60)}:${String(el % 60).padStart(2, '0')}`;
  return (
    <div className={`today-bar${over ? ' over' : ''}`}>
      <span className="small muted">{t('todayTitle')} {s.idx + 1}/{s.items.length}</span>
      <span className="today-what">{label(it)}</span>
      <span className="small">{mmss} / {it.minutes}:00</span>
      <button className={`btn small ${over ? 'primary' : ''}`} onClick={nextToday}>{s.idx + 1 === s.items.length ? t('todayFinish') : `${t('next')} ▶`}</button>
      <button className="btn small ghost icon" aria-label={t('todayStop')} title={t('todayStop')} onClick={endToday}>×</button>
    </div>
  );
}
