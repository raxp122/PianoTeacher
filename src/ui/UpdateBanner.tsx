import { useEffect, useState } from 'react';
import { useT } from '../i18n';

/** The entry script of a page ("assets/index-AbC123.js"): it changes with every deploy. */
export function entryScript(html: string): string | null {
  return /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;
}

/**
 * The app is a single page: moving between its pages never reloads it, so a tab
 * left open keeps running an old version. Check now and then and offer to update.
 */
export function UpdateBanner() {
  const t = useT();
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const mine = entryScript(document.documentElement.innerHTML);
    if (!mine) return;
    const check = async () => {
      try {
        const res = await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const theirs = entryScript(await res.text());
        if (theirs && theirs !== mine) setFresh(true);
      } catch { /* offline */ }
    };
    const first = window.setTimeout(check, 5000);
    const id = window.setInterval(check, 10 * 60 * 1000);
    const onVis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(first); clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  if (!fresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>{t('updateReady')}</span>
      <button className="btn small primary" onClick={() => location.reload()}>{t('updateNow')}</button>
      <button className="btn small ghost icon" aria-label={t('close')} onClick={() => setFresh(false)}>×</button>
    </div>
  );
}

/** Build date for the settings page ("17/12/2026, 18:05"). */
export function buildLabel(lang: string): string {
  try { return new Date(__BUILD_TIME__).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }); } catch { return __BUILD_TIME__; }
}
