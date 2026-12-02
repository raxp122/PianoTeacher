import { useT } from '../i18n';
import { sightId, type SightParams } from '../songs/sight';
import { practicePrefs } from '../state/practice';
import { settings } from '../state/settings';
import { createStore } from '../state/store';
import { Row, Seg } from './controls';

export const sightPrefs = createStore<Omit<SightParams, 'seed'>>('pt.sight', { level: 1, hands: 'R', bars: 4, bpm: 70 });

/** Open a freshly generated melody in the player (sheet view, wait mode). */
export function openNewSight(go: (r: string) => void, p = sightPrefs.get()) {
  settings.set({ playerView: 'sheet' });
  practicePrefs.set({ mode: 'wait', hands: 'both', autoTempo: false });
  const seed = Math.floor(Math.random() * 1e9);
  go(`play/${encodeURIComponent(sightId({ ...p, seed }))}`);
}

export function SightPage({ go }: { go: (r: string) => void }) {
  const t = useT();
  const p = sightPrefs.use();
  return (
    <div className="container">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="btn ghost icon" onClick={() => go('exercises')} aria-label={t('back')}>←</button>
        <h1 style={{ margin: 0 }}>{t('exSight')}</h1>
      </div>
      <p className="muted">{t('sightHelp')}</p>
      <div className="card">
        <Row label={t('exLevel')} help={t(`sightL${p.level}` as 'sightL1')}>
          <Seg value={p.level} onChange={(v) => sightPrefs.set({ level: v })} options={[1, 2, 3, 4, 5].map((n) => [n, String(n)])} />
        </Row>
        <Row label={t('hands')}>
          <Seg value={p.hands} onChange={(v) => sightPrefs.set({ hands: v })}
            options={[['R', t('handRight')], ['L', t('handLeft')], ['B', t('handBoth')]]} />
        </Row>
        <Row label={t('bars')}><Seg value={p.bars} onChange={(v) => sightPrefs.set({ bars: v })} options={[[4, '4'], [8, '8']]} /></Row>
        <Row label={<>{t('bpm')} <b>{p.bpm}</b></>}>
          <input type="range" min={40} max={140} step={2} value={p.bpm} onChange={(e) => sightPrefs.set({ bpm: Number(e.target.value) })} />
        </Row>
      </div>
      <div style={{ margin: '14px 0' }}>
        <button className="btn primary" onClick={() => openNewSight(go, p)}>▶ {t('sightGenerate')}</button>
      </div>
      <p className="muted small">{t('sightTip')}</p>
    </div>
  );
}
