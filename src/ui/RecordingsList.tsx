import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { importMidiData } from '../state/library';
import {
  deleteRecording, downloadBytes, playRecording, recordingToMidi, renameRecording, useRecordings, type Recording,
} from '../state/recordings';

function fmt(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function RecordingsList({ open }: { open: (id: string) => void }) {
  const t = useT();
  const recs = useRecordings();
  const [playing, setPlaying] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  if (!recs || recs.length === 0) return <p className="muted small">{t('recNone')}</p>;

  const play = (r: Recording) => {
    stopRef.current?.();
    if (playing === r.id) { setPlaying(null); return; }
    stopRef.current = playRecording(r, () => setPlaying(null));
    setPlaying(r.id);
  };
  const fileName = (r: Recording) => `${r.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'recording'}.mid`;

  return (
    <div className="card">
      {recs.map((r) => (
        <div key={r.id} className="row result-row">
          <div className="label">
            <div className="result-name" title={t('rename')} style={{ cursor: 'text' }}
              onClick={() => { const n = prompt(t('rename'), r.name); if (n?.trim()) void renameRecording(r, n.trim()); }}>
              {r.name}
            </div>
            <small>{fmt(r.durationMs)} · {r.events.filter((e) => e.type === 'on').length} {t('notes')}</small>
          </div>
          <button className="btn small" onClick={() => play(r)}>{playing === r.id ? `■ ${t('stop')}` : '▶'}</button>
          <button className="btn small" onClick={() => downloadBytes(recordingToMidi(r), fileName(r))}>⬇ MIDI</button>
          <button className="btn small" title={t('recPractice')} onClick={async () => {
            const bytes = recordingToMidi(r);
            const id = await importMidiData(bytes.slice().buffer as ArrayBuffer, r.name, `fromrec-${r.id}`);
            open(id);
          }}>{t('recPractice')}</button>
          <button className="btn small ghost" onClick={() => { if (confirm(t('confirmDelete'))) void deleteRecording(r.id); }} aria-label={t('delete')}>✕</button>
        </div>
      ))}
    </div>
  );
}
