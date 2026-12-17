import { TodayCard } from './today';
import { useDifficulty } from '../state/difficulty';
import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { AUDIO_EXT, deleteImported, importMidiFile, SHELVES, shelfOf, updateImported, useImportedSongs, type Shelf, type StoredSong } from '../state/library';
import { songStats } from '../state/practice';
import { stars } from '../state/activity';
import { Stars } from './Progress';
import { RecordingsList } from './RecordingsList';
import { ReviewSection } from './ReviewSection';

function LevelDots({ id, version }: { id: string; version: number }) {
  const t = useT();
  const d = useDifficulty(id, version);
  if (!d) return null;
  return (
    <span className="level" title={`${t('difficulty')} ${d.level}/5`} aria-label={`${t('difficulty')} ${d.level}/5`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= d.level ? 'on' : ''} />)}
    </span>
  );
}

const SHELF_KEY = { learning: 'shelfLearning', learned: 'shelfLearned', future: 'shelfFuture' } as const;
const SHELF_SUB = { learning: 'shelfLearningSub', learned: 'shelfLearnedSub', future: 'shelfFutureSub' } as const;

export function Library({ open, edit }: { open: (id: string) => void; edit: (id: string) => void }) {
  const t = useT();
  const stats = songStats.use();
  const imported = useImportedSongs();
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const card = (s: StoredSong) => (
    <div key={s.id} className="song-card" onClick={() => open(s.id)} role="button" tabIndex={0}>
      <div className="song-title">{s.title}</div>
      <div className="song-meta">
        <LevelDots id={s.id} version={s.addedAt + (s.data?.byteLength ?? 0) + (s.musicxml?.length ?? 0)} />
        <span className="muted small">{s.audio ? `🎧 ${t('audioBadge')}` : s.musicxml ? 'MusicXML' : s.editorDoc ? t('editorMade') : 'MIDI'}</span>
        {best(s.id)}
      </div>
      <div className="song-actions">
        <select className="shelf-move small" value={shelfOf(s)} title={t('shelfMove')} aria-label={t('shelfMove')}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => void updateImported(s.id, { shelf: e.target.value as Shelf })}>
          {SHELVES.map((sh) => <option key={sh} value={sh}>{t(SHELF_KEY[sh])}</option>)}
        </select>
        <button className="btn ghost small" onClick={(e) => { e.stopPropagation(); edit(s.id); }}>{t('edit')}</button>
        <button className="btn ghost small" onClick={(e) => {
          e.stopPropagation();
          if (confirm(t('confirmDelete'))) void deleteImported(s.id);
        }}>{t('delete')}</button>
      </div>
    </div>
  );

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
        if (AUDIO_EXT.test(f.name)) setNotice(t('audioAnalyzing'));
        const r = await importMidiFile(f);
        setNotice('');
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
        <input ref={fileRef} type="file" accept=".mid,.midi,.kar,.musicxml,.xml,.mxl,audio/midi,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,audio/*" multiple hidden onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {error && <div className="notice" style={{ marginTop: 10 }}>{error}</div>}
      {notice && <div className="notice" style={{ marginTop: 10 }}>{notice}</div>}
      <div style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => edit('new')}>✎ {t('editorNew')}</button>
      </div>

      <TodayCard />

      {imported && imported.length === 0 && <><h2>{t('yourSongs')}</h2><p className="muted small">{t('noImported')}</p></>}
      {imported && imported.length > 0 && SHELVES.map((sh) => {
        const list = imported.filter((s) => shelfOf(s) === sh);
        if (sh !== 'learning' && list.length === 0) return null;
        return (
          <section key={sh} className="shelf">
            <h2>{t(SHELF_KEY[sh])} <span className="muted small">{list.length}</span></h2>
            <p className="muted small shelf-sub">{t(SHELF_SUB[sh])}</p>
            {list.length === 0 && <p className="muted small">{t('shelfEmpty')}</p>}
            <div className="song-grid">
              {list.map((s) => card(s))}
            </div>
          </section>
        );
      })}

      <ReviewSection open={open} />

      <h2>{t('recordings')}</h2>
      <RecordingsList open={open} />

    </div>
  );
}
