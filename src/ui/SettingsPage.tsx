import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { midi } from '../input/midi';
import { settings, type Accent } from '../state/settings';
import { useMidi } from '../state/useMidi';
import { Row, Seg, Switch } from './controls';

const ACCENTS: [Accent, string][] = [
  ['violet', '#6d5dfc'], ['blue', '#2f7cf6'], ['teal', '#10a39a'], ['orange', '#f2711c'], ['pink', '#e0428f'],
];

export function SettingsPage() {
  const t = useT();
  const s = settings.use();
  const m = useMidi();
  const set = settings.set;
  return (
    <div className="container">
      <h1>{t('settingsTitle')}</h1>

      <h2>{t('devices')}</h2>
      {(!m.supported || m.status === 'unsupported') && <div className="notice" style={{ marginBottom: 12 }}>{t('midiUnsupportedHelp')}</div>}
      <div className="card">
        <Row label={t('inputs')}>
          <span className="muted small">{m.inputs.length ? m.inputs.map((i) => i.name).join(', ') : t('midiNoDevice')}</span>
        </Row>
        <Row label={t('midiOutput')}>
          <select value={s.midiOutputId ?? ''} onChange={(e) => set({ midiOutputId: e.target.value || null })}>
            <option value="">{t('none')}</option>
            {m.outputs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="btn" disabled={!s.midiOutputId} onClick={() => [60, 64, 67, 72].forEach((p, i) => setTimeout(() => midi.send(p, 80, 400), i * 180))}>
            {t('testOutput')}
          </button>
        </Row>
      </div>

      <h2>{t('sound')}</h2>
      <div className="card">
        <Row label={t('echoInput')} help={t('echoInputHelp')}>
          <Switch checked={s.echoInput} onChange={(v) => set({ echoInput: v })} />
        </Row>
        <Row label={t('playbackTarget')}>
          <Seg value={s.playbackTarget} onChange={(v) => set({ playbackTarget: v })}
            options={[['app', t('targetApp')], ['piano', t('targetPiano')], ['both', t('targetBoth')]]} />
        </Row>
        <Row label={t('volume')}>
          <input type="range" min={0} max={1} step={0.05} value={s.volume}
            onChange={(e) => set({ volume: Number(e.target.value) })}
            onPointerUp={() => synth.play(67, 90, 0.4, 'vol-test')} />
        </Row>
      </div>

      <h2>{t('appearance')}</h2>
      <div className="card">
        <Row label={t('language')}>
          <Seg value={s.lang} onChange={(v) => set({ lang: v })} options={[['it', 'Italiano'], ['en', 'English']]} />
        </Row>
        <Row label={t('noteNaming')}>
          <Seg value={s.naming} onChange={(v) => set({ naming: v })} options={[['solfege', 'Do Re Mi'], ['letter', 'C D E']]} />
        </Row>
        <Row label={t('keyLabels')}>
          <Switch checked={s.showKeyLabels} onChange={(v) => set({ showKeyLabels: v })} />
        </Row>
        <Row label={t('theme')}>
          <Seg value={s.theme} onChange={(v) => set({ theme: v })}
            options={[['auto', t('themeAuto')], ['light', t('themeLight')], ['dark', t('themeDark')]]} />
        </Row>
        <Row label={t('accent')}>
          <div className="swatches">
            {ACCENTS.map(([a, color]) => (
              <button key={a} className="swatch" style={{ background: color }} aria-label={a}
                aria-pressed={s.accent === a} onClick={() => set({ accent: a })} />
            ))}
          </div>
        </Row>
      </div>
    </div>
  );
}
