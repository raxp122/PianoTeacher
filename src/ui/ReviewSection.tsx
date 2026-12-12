import { useState } from 'react';
import { useT } from '../i18n';
import { dueCards, REVIEW_PASSES, type ReviewCard } from '../practice/review';
import { reviewStore, setActiveReview } from '../state/review';
import { settings } from '../state/settings';

const title = (t: string, lang: 'it' | 'en') => {
  const p = t.split(' / ');
  return p.length === 2 ? (lang === 'it' ? p[0] : p[1]) : t;
};

const SHOWN = 10;
const OPEN_KEY = 'pt.reviewOpen';
const readOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };

/** Library box (collapsed by default) with the difficult passages due for review today. */
export function ReviewSection({ open }: { open: (id: string) => void }) {
  const t = useT();
  const [expanded, setExpanded] = useState(readOpen);
  const [showAll, setShowAll] = useState(false);
  const { lang } = settings.use();
  const { cards } = reviewStore.use();
  const all = Object.values(cards);
  if (all.length === 0) return null;
  const now = Date.now();
  const due = dueCards(cards, now);
  const later = all.filter((c) => !due.includes(c)).sort((a, b) => a.due - b.due);
  const hands = (h: ReviewCard['hands']) => (h === 'L' ? t('handLeft') : h === 'R' ? t('handRight') : t('handBoth'));
  const remove = (id: string) => {
    const next = { ...reviewStore.get().cards };
    delete next[id];
    reviewStore.set({ cards: next });
  };
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' });
  return (
    <details className="review-box card" open={expanded}
      onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setExpanded(o); try { localStorage.setItem(OPEN_KEY, o ? '1' : '0'); } catch { /* private mode */ } }}>
      <summary className="review-head">
        <h2>{t('reviewTitle')} {due.length > 0 && <span className="badge">{due.length}</span>}</h2>
        {!expanded && <span className="muted small">{due.length > 0 ? t('reviewToday') : t('reviewNone')}</span>}
      </summary>
      <p className="muted small" style={{ marginTop: -6 }}>{t('reviewSub').replace('{m}', String(REVIEW_PASSES))}</p>
      {due.length === 0 && <p className="small">{t('reviewNone')}</p>}
      {due.length > 0 && <div className="small muted" style={{ marginBottom: 6 }}>{t('reviewToday')}</div>}
      <ul className="review-list">
        {(showAll ? due : due.slice(0, SHOWN)).map((c) => (
          <li key={c.id}>
            <button className="btn primary small" onClick={() => { setActiveReview(c.id); open(c.songId); }}>▶ {t('reviewStart')}</button>
            <span className="review-what"><b>{title(c.title, lang)}</b> · {t('bars')} {c.start + 1}{c.end - c.start > 1 ? `–${c.end}` : ''} · {hands(c.hands)}</span>
            <button className="btn ghost small icon" title={t('reviewRemove')} aria-label={t('reviewRemove')} onClick={() => remove(c.id)}>×</button>
          </li>
        ))}
      </ul>
      {due.length > SHOWN && (
        <button className="btn ghost small" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
          {showAll ? t('reviewShowLess') : t('reviewShowAll').replace('{n}', String(due.length))}
        </button>
      )}
      {later.length > 0 && (
        <details className="small">
          <summary className="muted">{t('reviewUpcoming')}: {later.length} · {t('reviewNext')} {fmt(later[0].due)}</summary>
          <ul className="review-list">
            {later.slice(0, SHOWN).map((c) => (
              <li key={c.id}>
                <span className="review-what">{fmt(c.due)} · <b>{title(c.title, lang)}</b> · {t('bars')} {c.start + 1}{c.end - c.start > 1 ? `–${c.end}` : ''} · {t('reviewBox')} {c.box}</span>
                <button className="btn ghost small icon" title={t('reviewRemove')} aria-label={t('reviewRemove')} onClick={() => remove(c.id)}>×</button>
              </li>
            ))}
          </ul>
          {later.length > SHOWN && <p className="muted">+{later.length - SHOWN}</p>}
        </details>
      )}
    </details>
  );
}
