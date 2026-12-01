import { useEffect, useState } from 'react';
import { noteName } from '../core/notes';
import { useT } from '../i18n';
import { mic } from '../input/mic';
import { settings } from '../state/settings';
import { useMic } from '../state/useMic';

/** While the mic is on: what it just heard (helps understand why a song waits). */
export function MicHeard() {
  const t = useT();
  const m = useMic();
  const { naming } = settings.use();
  const [shown, setShown] = useState<number[]>([]);
  useEffect(() => {
    if (!m.lastNotes.length) return;
    setShown(m.lastNotes);
    const id = setTimeout(() => setShown([]), 2000);
    return () => clearTimeout(id);
  }, [m.lastNotes]);
  if (!mic.active) return null;
  return (
    <div className="mic-heard" aria-live="polite">
      {m.status === 'calibrating' ? (
        <span className="muted">{t('micCalibrating')}</span>
      ) : (
        <>
          <span className="muted">{t('micHeard')}</span>
          {shown.length ? shown.map((p) => <b key={p}>{noteName(p, naming)}</b>) : <span className="muted">—</span>}
        </>
      )}
    </div>
  );
}
