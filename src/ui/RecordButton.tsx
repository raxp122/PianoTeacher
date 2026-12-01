import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { playRecording, recorder, type Recording } from '../state/recordings';
import { settings } from '../state/settings';

function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function defaultRecordingName(lang: 'it' | 'en') {
  const d = new Date();
  return `${lang === 'it' ? 'Registrazione' : 'Recording'} ${d.toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}`;
}

export function RecordButton() {
  const t = useT();
  const { lang } = settings.use();
  const [rec, setRec] = useState(recorder.recording);
  const [elapsed, setElapsed] = useState(0);
  const [last, setLast] = useState<Recording | null>(null);
  const [playing, setPlaying] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => recorder.subscribe(() => setRec(recorder.recording)), []);
  useEffect(() => {
    if (!rec) return;
    const id = setInterval(() => setElapsed(recorder.elapsedMs), 250);
    return () => clearInterval(id);
  }, [rec]);
  useEffect(() => () => stopRef.current?.(), []);

  const toggle = async () => {
    if (recorder.recording) {
      const r = await recorder.end(defaultRecordingName(lang));
      setLast(r);
      setElapsed(0);
    } else {
      stopRef.current?.();
      setPlaying(false);
      setLast(null);
      recorder.begin();
    }
  };

  const play = () => {
    if (!last) return;
    if (playing) { stopRef.current?.(); setPlaying(false); return; }
    stopRef.current = playRecording(last, () => setPlaying(false));
    setPlaying(true);
  };

  return (
    <div className="rec-wrap">
      <button className={`btn ${rec ? 'rec-on' : ''}`} onClick={() => void toggle()}>
        <span className="rec-dot" /> {rec ? `${t('recStop')} ${fmt(elapsed)}` : t('record')}
      </button>
      {rec && elapsed === 0 && <span className="muted small">{t('recWaiting')}</span>}
      {last && !rec && (
        <>
          <button className="btn" onClick={play}>{playing ? `■ ${t('stop')}` : `▶ ${t('recListen')}`}</button>
          <span className="muted small">{t('recSaved')}</span>
        </>
      )}
    </div>
  );
}
