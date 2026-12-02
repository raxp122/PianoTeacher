import { useT } from '../i18n';
import { keyName, parseTechId, techId, techTitle, type TechParams, type TechType } from '../songs/technique';
import { practicePrefs, songStats } from '../state/practice';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import { stars } from '../state/activity';
import { Row, Seg } from './controls';
import { Stars } from './Progress';

const prefs = createStore<TechParams>('pt.technique', { type: 'major', root: 0, octaves: 1, sub: 1, bpm: 70 });

const TYPES: TechType[] = ['major', 'natural-minor', 'harmonic-minor', 'melodic-minor', 'chromatic', 'arp-major', 'arp-minor'];

export function TechniquePage({ go }: { go: (r: string) => void }) {
  const t = useT();
  const { lang, naming } = settings.use();
  const p = prefs.use();
  const stats = songStats.use();
  const start = (params: TechParams) => {
    prefs.set(params);
    practicePrefs.set({ metronome: practicePrefs.get().metronome === 'off' ? 'beat' : practicePrefs.get().metronome, countIn: true });
    go(`play/${encodeURIComponent(techId(params))}`);
  };
  const done = Object.entries(stats)
    .filter(([id]) => id.startsWith('tech:'))
    .sort((a, b) => b[1].lastPlayed - a[1].lastPlayed)
    .slice(0, 12);

  return (
    <div className="container">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="btn ghost icon" onClick={() => go('exercises')} aria-label={t('back')}>←</button>
        <h1 style={{ margin: 0 }}>{t('exTechnique')}</h1>
      </div>
      <p className="muted">{t('techniqueHelp')}</p>
      <div className="card">
        <Row label={t('techType')}>
          <select value={p.type} onChange={(e) => prefs.set({ type: e.target.value as TechType })}>
            {TYPES.map((ty) => <option key={ty} value={ty}>{t(`tt_${ty}` as 'tt_major')}</option>)}
          </select>
        </Row>
        <Row label={t('techKey')}>
          <div className="answer-grid" style={{ marginTop: 0, justifyContent: 'flex-end' }}>
            {Array.from({ length: 12 }, (_, i) => (
              <button key={i} className="btn small" aria-pressed={p.root === i}
                style={p.root === i ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                onClick={() => prefs.set({ root: i })}>{keyName(i, p.type, naming)}</button>
            ))}
          </div>
        </Row>
        <Row label={t('techOctaves')}>
          <Seg value={p.octaves} onChange={(v) => prefs.set({ octaves: v })} options={[[1, '1'], [2, '2']]} />
        </Row>
        <Row label={t('techRhythm')}>
          <Seg value={p.sub} onChange={(v) => prefs.set({ sub: v })} options={[[1, `♩ ${t('techQuarters')}`], [2, `♪ ${t('techEighths')}`]]} />
        </Row>
        <Row label={<>{t('bpm')} <b>{p.bpm}</b></>}>
          <input type="range" min={40} max={160} step={2} value={p.bpm} onChange={(e) => prefs.set({ bpm: Number(e.target.value) })} />
        </Row>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
        <button className="btn primary" onClick={() => start(p)}>▶ {techTitle(p, lang, naming)}</button>
      </div>
      {done.length > 0 && (
        <>
          <h2>{t('techRecent')}</h2>
          <div className="card">
            {done.map(([id, st]) => {
              const tp = parseTechId(id);
              if (!tp) return null;
              return (
                <div key={id} className="row result-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => start(tp)}>
                  <div className="label">
                    <div className="result-name">{techTitle(tp, lang, naming)}</div>
                    <small>{tp.bpm} BPM · {tp.sub === 2 ? t('techEighths') : t('techQuarters')} · {t('best')} {Math.round(st.bestAccuracy * 100)}%</small>
                  </div>
                  <Stars n={stars(st.bestAccuracy)} />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
