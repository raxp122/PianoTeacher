import { useEffect, useRef, useState } from 'react';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { downloadOnline, manualSearchUrl, searchOnline, type OnlineMidi } from '../songs/bitmidi';
import { defaultImportOptions, midiToSong, parseMidi } from '../songs/midiImport';
import { importMidiData, useImportedSongs } from '../state/library';

const PREVIEW_SEC = 15;

export function OnlineSearch({ open }: { open: (id: string) => void }) {
  const t = useT();
  const imported = useImportedSongs();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; results: OnlineMidi[]; pageTotal: number; total: number }>(
    { status: 'idle', results: [], pageTotal: 0, total: 0 },
  );
  const [busy, setBusy] = useState<number | null>(null);
  const [itemError, setItemError] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  const abort = useRef<AbortController | null>(null);

  const stopPreview = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    synth.allOff();
    setPreviewing(null);
  };
  useEffect(() => stopPreview, []);

  const run = async (query: string, p: number) => {
    if (!query.trim()) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const r = await searchOnline(query.trim(), p, ctrl.signal);
      setState({ status: 'done', ...r });
      setPage(p);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setState({ status: 'error', results: [], pageTotal: 0, total: 0 });
    }
  };

  const idOf = (m: OnlineMidi) => `bitmidi-${m.id}`;
  const have = (m: OnlineMidi) => imported?.some((s) => s.id === idOf(m));

  const add = async (m: OnlineMidi, thenOpen: boolean) => {
    setBusy(m.id);
    setItemError(null);
    try {
      const data = await downloadOnline(m);
      await importMidiData(data, m.name, idOf(m));
      if (thenOpen) open(idOf(m));
    } catch {
      setItemError(m.id);
    } finally {
      setBusy(null);
    }
  };

  const preview = async (m: OnlineMidi) => {
    if (previewing === m.id) { stopPreview(); return; }
    stopPreview();
    setBusy(m.id);
    setItemError(null);
    try {
      const data = await downloadOnline(m);
      const song = midiToSong(parseMidi(data), { id: 'preview', title: m.name }, defaultImportOptions());
      synth.unlock();
      const first = song.notes[0]?.time ?? 0;
      for (const n of song.notes) {
        const at = n.time - first;
        if (at > PREVIEW_SEC) break;
        timers.current.push(window.setTimeout(() => synth.play(n.pitch, n.velocity, Math.min(n.duration, 2), `pv:${n.pitch}`), at * 1000));
      }
      timers.current.push(window.setTimeout(stopPreview, (PREVIEW_SEC + 1) * 1000));
      setPreviewing(m.id);
    } catch {
      setItemError(m.id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <form className="search-row" onSubmit={(e) => { e.preventDefault(); void run(q, 0); }}>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('onlinePlaceholder')} aria-label={t('onlineSearch')} />
        <button className="btn primary" type="submit" disabled={!q.trim() || state.status === 'loading'}>
          {state.status === 'loading' ? '…' : t('search')}
        </button>
      </form>
      <p className="muted small" style={{ margin: '6px 2px 0' }}>{t('onlineHint')}</p>

      {state.status === 'error' && (
        <div className="notice" style={{ marginTop: 10 }}>
          {t('onlineError')}{' '}
          <a href={manualSearchUrl(q)} target="_blank" rel="noreferrer">{t('onlineOpenSite')}</a>
        </div>
      )}
      {state.status === 'done' && state.results.length === 0 && <p className="muted small">{t('onlineNone')}</p>}
      {state.results.length > 0 && (
        <div className="card" style={{ marginTop: 10 }}>
          {state.results.map((m) => (
            <div key={m.id} className="row result-row">
              <div className="label">
                <div className="result-name">{m.name}</div>
                <small>
                  {m.plays.toLocaleString()} {t('plays')} · <a href={m.pageUrl} target="_blank" rel="noreferrer">BitMidi</a>
                  {itemError === m.id && <span style={{ color: 'var(--bad)' }}> · {t('onlineItemError')}</span>}
                </small>
              </div>
              <button className="btn small" disabled={busy === m.id} onClick={() => void preview(m)}>
                {previewing === m.id ? `■ ${t('stop')}` : `▶ ${t('preview')}`}
              </button>
              {have(m)
                ? <button className="btn small" onClick={() => open(idOf(m))}>{t('openSong')}</button>
                : <button className="btn small primary" disabled={busy === m.id} onClick={() => void add(m, false)}>{busy === m.id ? '…' : `+ ${t('add')}`}</button>}
            </div>
          ))}
          {state.pageTotal > 1 && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn small" disabled={page === 0} onClick={() => void run(q, page - 1)}>←</button>
              <span className="muted small">{page + 1} / {state.pageTotal}</span>
              <button className="btn small" disabled={page + 1 >= state.pageTotal} onClick={() => void run(q, page + 1)}>→</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
