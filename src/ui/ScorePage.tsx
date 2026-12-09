import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { getStored, loadSong } from '../state/library';
import { songToMusicXml } from '../songs/toMusicXml';
import { displayTitle } from '../songs/types';
import { settings } from '../state/settings';

type Osmd = import('opensheetmusicdisplay').OpenSheetMusicDisplay;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/vnd.recordare.musicxml+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Engraved score (OpenSheetMusicDisplay, loaded on demand): the original MusicXML when the song
 * came from one, otherwise a score generated from the notes. Printable and exportable.
 */
export function ScorePage({ songId, back }: { songId: string; back: () => void }) {
  const t = useT();
  const { lang } = settings.use();
  const box = useRef<HTMLDivElement>(null);
  const osmd = useRef<Osmd | null>(null);
  const [doc, setDoc] = useState<{ title: string; xml: string; generated: boolean } | null | undefined>(undefined);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [song, stored] = await Promise.all([loadSong(songId), getStored(songId).catch(() => undefined)]);
      if (!live) return;
      if (!song) { setDoc(null); return; }
      const original = stored?.musicxml && !stored.editorDoc ? stored.musicxml : null;
      setDoc({ title: song.title, xml: original ?? songToMusicXml(song), generated: !original });
    })();
    return () => { live = false; };
  }, [songId]);

  useEffect(() => {
    if (!doc || !box.current) return;
    let live = true;
    setState('loading');
    void (async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
        if (!live || !box.current) return;
        box.current.innerHTML = '';
        const o = new OpenSheetMusicDisplay(box.current, {
          autoResize: true, backend: 'svg', drawTitle: true, drawPartNames: false, drawingParameters: 'default',
        });
        await o.load(doc.xml);
        if (!live) return;
        o.zoom = zoom;
        o.render();
        osmd.current = o;
        setState('ready');
      } catch (e) {
        console.error(e);
        if (live) setState('error');
      }
    })();
    return () => { live = false; osmd.current?.clear(); osmd.current = null; };
    // Zoom is applied by its own effect; reloading for it would be wasteful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  useEffect(() => {
    const o = osmd.current;
    if (!o || state !== 'ready') return;
    o.zoom = zoom;
    o.render();
  }, [zoom, state]);

  if (doc === null) return <div className="container"><p>{t('notFound')}</p><button className="btn" onClick={back}>← {t('back')}</button></div>;
  const title = doc ? displayTitle(doc.title, lang) : '';
  const fileName = `${(doc?.title ?? 'score').replace(/[\\/:*?"<>|]+/g, '_')}.musicxml`;

  return (
    <div className="score-page">
      <div className="toolbar no-print">
        <button className="btn ghost icon" onClick={back} aria-label={t('back')}>←</button>
        <div className="title" title={title}>{title}</div>
        <div className="spacer" />
        <button className="btn icon" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))} aria-label={t('zoomOut')} title={t('zoomOut')}>−</button>
        <span className="muted small">{Math.round(zoom * 100)}%</span>
        <button className="btn icon" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} aria-label={t('zoomIn')} title={t('zoomIn')}>+</button>
        <button className="btn" disabled={state !== 'ready'} onClick={() => window.print()}>⎙ {t('scorePrint')}</button>
        <button className="btn" disabled={!doc} onClick={() => doc && download(fileName, doc.xml)}>⤓ MusicXML</button>
      </div>
      {doc?.generated && state === 'ready' && <p className="muted small no-print score-note">{t('scoreGenerated')}</p>}
      {state === 'loading' && <p className="muted container">{t('loading')}</p>}
      {state === 'error' && <p className="container">{t('scoreError')}</p>}
      <div className="score-sheet" ref={box} style={state === 'error' ? { display: 'none' } : undefined} />
    </div>
  );
}
