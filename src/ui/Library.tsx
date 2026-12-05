import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { builtinSongs } from '../songs/library';
import { deleteImported, importMidiFile, useImportedSongs } from '../state/library';
import { songStats } from '../state/practice';
import { stars } from '../state/activity';
import { Stars } from './Progress';
import { settings } from '../state/settings';
import { RecordingsList } from './RecordingsList';

function Level({ n }: { n: number }) {
  return (
    <span className="level" aria-label={`level ${n}`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}
    </span>
  );
}

function splitTitle(title: string, lang: 'it' | 'en') {
  const parts = title.split(' / ');
  if (parts.length !== 2) return title;
  return lang === 'it' ? parts[0] : parts[1];
}

export function Library({ open, edit }: { open: (id: string) => void; edit: (id: string) => void }) {
  const t = useT();
  const { lang } = settings.use();
  const stats = songStats.use();
  const imported = useImportedSongs();
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleFiles = async (list: FileList | null) => {
    setError('');
    setNotice('');
    // Copy now: the input is reset right after, which empties the live FileList.
    const files = list ? Array.from(list) : [];
    if (!files.length) return;
    let last = '';
    const dups: string[] = [];
    for (const f of files) {
      try {
        const r = await importMidiFile(f);
        last = r.id;
        if (r.duplicate) dups.push(r.title);
      } catch {
        setError(t('importError'));
      }
    }
    if (dups.length) setNotice(t('importDuplicate').replace('{titles}', dups.join(', ')));
    if (last && files.length === 1 && !dups.length) open(last);
  };

  const best = (id: string) => {
    const s = stats[id];
    return s && s.bestAccuracy > 0 ? <><Stars n={stars(s.bestAccuracy)} /><span className="badge">{Math.round(s.bestAccuracy * 100)}%</span></> : null;
  };

  return (
    <div className="container">
      <h1>{t('libraryTitle')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('librarySub')}</p>

      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handleFiles(e.dataTransfer.files); }}
        role="button"
        tabIndex={0}
      >
        <strong>{t('importMidi')}</strong>
        <span className="muted small">{t('dropHint')}</span>
        <input ref={fileRef} type="file" accept=".mid,.midi,.kar,.musicxml,.xml,.mxl,audio/midi" multiple hidden onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {error && <div className="notice" style={{ marginTop: 10 }}>{error}</div>}
      {notice && <div className="notice" style={{ marginTop: 10 }}>{notice}</div>}
      <div style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => edit('new')}>✎ {t('editorNew')}</button>
      </div>

      <h2>{t('yourSongs')}</h2>
      {imported && imported.length === 0 && <p className="muted small">{t('noImported')}</p>}
      <div className="song-grid">
        {imported?.map((s) => (
          <div key={s.id} className="song-card" onClick={() => open(s.id)} role="button" tabIndex={0}>
            <div className="song-title">{s.title}</div>
            <div className="song-meta">
              <span className="muted small">{s.musicxml ? 'MusicXML' : s.editorDoc ? t('editorMade') : 'MIDI'}</span>
              {best(s.id)}
            </div>
            <div className="song-actions">
              <button className="btn ghost small" onClick={(e) => { e.stopPropagation(); edit(s.id); }}>{t('edit')}</button>
              <button className="btn ghost small" onClick={(e) => {
                e.stopPropagation();
                if (confirm(t('confirmDelete'))) void deleteImported(s.id);
              }}>{t('delete')}</button>
            </div>
          </div>
        ))}
      </div>

      <h2>{t('recordings')}</h2>
      <RecordingsList open={open} />

      <h2>{t('builtin')}</h2>
      <div className="song-grid">
        {builtinSongs().map((s) => (
          <div key={s.id} className="song-card" onClick={() => open(s.id)} role="button" tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && open(s.id)}>
            <div className="song-title">{splitTitle(s.title, lang)}</div>
            <div className="muted small">{s.composer === 'Esercizio' && lang === 'en' ? t('exercise') : s.composer}</div>
            <div className="song-meta">
              <Level n={s.level} />
              {s.pedal.length > 0 && <span className="badge">{t('pedal')}</span>}
              {best(s.id)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
