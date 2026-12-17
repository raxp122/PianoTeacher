import { PianoVoicePicker } from './PianoVoicePicker';
import { synth } from '../audio/synth';
import { FEATURES } from '../features';
import { useT } from '../i18n';
import { mic } from '../input/mic';
import { midi } from '../input/midi';
import { noteName } from '../core/notes';
import { useMic } from '../state/useMic';
import { settings, type Accent } from '../state/settings';
import { useMidi } from '../state/useMidi';
import { BackupSection } from './BackupSection';
import { buildLabel } from './UpdateBanner';
import { LatencyCalibration } from './LatencyCalibration';
import { HandReach } from './HandReach';
import { Row, Seg, Switch } from './controls';

const ACCENTS: [Accent, string][] = [
  ['violet', '#6d5dfc'], ['blue', '#2f7cf6'], ['teal', '#10a39a'], ['orange', '#f2711c'], ['pink', '#e0428f'],
];

export function SettingsPage() {
  const t = useT();
  const s = settings.use();
  const m = useMidi();
  const ms = useMic();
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
        <LatencyCalibration />
        <Row label={t('thru')} help={<>{t('thruHelp')}{s.thru && <><br />{t('thruFallback')}</>}{!s.midiOutputId && <><br /><b>{t('thruNeedsOutput')}</b></>}</>}>
          <Switch checked={s.thru && !!s.midiOutputId} disabled={!s.midiOutputId} onChange={(v) => set({ thru: v })} />
        </Row>
        <Row label={t('pianoCommands')} help={t('pianoCommandsHelp')}>
          <Switch checked={s.pianoCommands} onChange={(v) => set({ pianoCommands: v })} />
        </Row>
      </div>

      {FEATURES.mic && (
        <>
      <h2>{t('micSection')}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{t('micHelp')}</p>
      <div className="card">
        <Row label={t('mic')}>
          {ms.status === 'on' && <span className="meter" style={{ width: 90 }}><i style={{ width: `${Math.round(ms.level * 100)}%` }} /><b style={{ left: `${Math.round(ms.gate * 100)}%` }} /></span>}
          {ms.status === 'on' && <button className="btn" onClick={() => mic.calibrate()}>{t('micRecalibrate')}</button>}
          <button className={`btn ${mic.active ? '' : 'primary'}`} disabled={!mic.supported} onClick={() => (mic.active ? mic.stop() : void mic.start())}>
            {ms.status === 'calibrating' ? t('micCalibrating') : mic.active ? t('micStop') : t('micStart')}
          </button>
        </Row>
        {ms.status === 'on' && (
          <Row label={t('micLastHeard')}>
            <span className="held-notes" style={{ margin: 0, minHeight: 0 }}>
              {ms.lastNotes.map((p) => <span key={p} className="pill">{noteName(p, s.naming)}</span>)}
            </span>
          </Row>
        )}
        <Row label={t('micMode')}>
          <Seg value={s.micMode} onChange={(v) => set({ micMode: v })} options={[['poly', t('micPoly')], ['mono', t('micMono')]]} />
        </Row>
        <Row label={<>{t('micSensitivity')} <b>{Math.round(s.micSensitivity * 100)}%</b></>} help={t('micSensitivityHelp')}>
          <input type="range" min={0.5} max={2} step={0.1} value={s.micSensitivity} onChange={(e) => set({ micSensitivity: Number(e.target.value) })} />
        </Row>
        <Row label={<>{t('micLatency')} <b>{s.micLatencyMs} ms</b></>} help={t('micLatencyHelp')}>
          <input type="range" min={0} max={150} step={5} value={s.micLatencyMs} onChange={(e) => set({ micLatencyMs: Number(e.target.value) })} />
        </Row>
      </div>
        </>
      )}

      <HandReach />

      <h2>{t('sound')}</h2>
      <div className="card">
        <Row label={t('echoInput')} help={t('echoInputHelp')}>
          <Switch checked={s.echoInput} onChange={(v) => set({ echoInput: v })} />
        </Row>
        <Row label={t('playbackTarget')}>
          <Seg value={s.playbackTarget} onChange={(v) => set({ playbackTarget: v })}
            options={[['app', t('targetApp')], ['piano', t('targetPiano')], ['both', t('targetBoth')]]} />
        </Row>
        <Row label={t('keepAwake')} help={t('keepAwakeHelp')}>
          <Switch checked={s.keepAwake} onChange={(v) => set({ keepAwake: v })} />
        </Row>
        <Row label={t('volume')}>
          <input type="range" min={0} max={1} step={0.05} value={s.volume}
            onChange={(e) => set({ volume: Number(e.target.value) })}
            onPointerUp={() => synth.play(67, 90, 0.4, 'vol-test')} />
        </Row>
      </div>

      <PianoVoicePicker />

      <h2>{t('computerKeyboard')}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{t('computerKeyboardHelp')}</p>
      <div className="card">
        <Row label={t('keyboardFollow')} help={t('keyboardFollowHelp')}>
          <Switch checked={s.keyboardFollow} onChange={(v) => set({ keyboardFollow: v })} />
        </Row>
        <Row label={t('computerKeyLabels')}>
          <Seg value={s.computerKeyLabels} onChange={(v) => set({ computerKeyLabels: v })}
            options={[['auto', t('themeAuto')], ['always', t('always')], ['never', t('never')]]} />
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

      <BackupSection />
      <p className="muted small" style={{ marginTop: 24 }}>{t('appVersion')}: {buildLabel(s.lang)}</p>
    </div>
  );
}
