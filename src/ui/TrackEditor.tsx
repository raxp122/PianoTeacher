import { useMemo, useState } from 'react';
import { noteName } from '../core/notes';
import { useT } from '../i18n';
import { autoTrackHands, describeTracks, parseMidi, type ImportOptions } from '../songs/midiImport';
import type { StoredSong } from '../state/library';
import { settings } from '../state/settings';
import { Seg } from './controls';

export function TrackEditor({ stored, onSave, onClose }: {
  stored: StoredSong;
  onSave: (o: ImportOptions) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { naming } = settings.use();
  const tracks = useMemo(() => describeTracks(parseMidi(stored.data)), [stored]);
  const auto = useMemo(() => autoTrackHands(tracks), [tracks]);
  const [opts, setOpts] = useState<ImportOptions>(stored.options);
  const value = (i: number) => opts.tracks[i] ?? auto[i] ?? 'off';
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{t('trackEditor')}</h3>
        <p className="muted small" style={{ marginTop: 0 }}>{t('trackEditorHelp')}</p>
        <div className="track-row">
          <div className="label">{t('splitMode')}</div>
          <Seg value={opts.handMode} onChange={(v) => setOpts({ ...opts, handMode: v })}
            options={[['auto', t('splitAuto')], ['split', t('splitFixed')]]} />
        </div>
        {opts.handMode === 'split' && (
          <div className="track-row">
            <div className="label">{t('splitAt')} <b>{noteName(opts.splitPitch, naming)}</b></div>
            <input type="range" min={36} max={84} value={opts.splitPitch}
              onChange={(e) => setOpts({ ...opts, splitPitch: Number(e.target.value) })} />
          </div>
        )}
        {tracks.filter((tr) => tr.noteCount > 0).map((tr) => (
          <div key={tr.index} className="track-row">
            <div className="label">
              <div><b>{tr.name}</b></div>
              <div className="muted small">{tr.noteCount} {t('notes')} · {tr.instrument}</div>
            </div>
            <select value={value(tr.index)} disabled={opts.handMode === 'split' && value(tr.index) !== 'off'}
              onChange={(e) => setOpts({ ...opts, tracks: { ...opts.tracks, [tr.index]: e.target.value as ImportOptions['tracks'][number] } })}>
              <option value="R">{t('handRight')}</option>
              <option value="L">{t('handLeft')}</option>
              <option value="auto">{t('handAuto')}</option>
              <option value="off">{t('trackOff')}</option>
            </select>
          </div>
        ))}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>{t('close')}</button>
          <button className="btn primary" onClick={() => onSave(opts)}>{t('save')}</button>
        </div>
      </div>
    </div>
  );
}
