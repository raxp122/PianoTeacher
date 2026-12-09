import { useEffect, useState } from 'react';
import { PANEL_VOICE, PIANO_VOICES, testVoice } from '../audio/pianoVoices';
import { useT } from '../i18n';
import { midi, type MidiState } from '../input/midi';
import { settings } from '../state/settings';
import { Row } from './controls';

function useHasOutput() {
  const [, setS] = useState<MidiState>(midi.state);
  useEffect(() => { const off = midi.subscribe(setS); return () => { off(); }; }, []);
  return midi.hasOutput;
}

/** Select of the piano voice for the app's parts. */
export function VoiceSelect({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const s = settings.use();
  return (
    <select className={compact ? 'shelf-move' : undefined} value={s.pianoVoice} aria-label={t('pianoVoice')}
      onChange={(e) => { const v = Number(e.target.value); settings.set({ pianoVoice: v }); testVoice(v); }}>
      <option value={PANEL_VOICE}>{t('pianoVoicePanel')}</option>
      {PIANO_VOICES.map((v) => <option key={v.program} value={v.program}>{s.lang === 'it' ? v.it : v.en}</option>)}
    </select>
  );
}

/** Settings card: choose and try the piano's voices (needs a MIDI output). */
export function PianoVoicePicker() {
  const t = useT();
  const s = settings.use();
  const hasOut = useHasOutput();
  if (!hasOut || !s.midiOutputId) return null;
  return (
    <>
      <h2>{t('pianoSounds')}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{t('pianoSoundsHelp')}</p>
      <div className="card">
        <Row label={t('pianoVoice')} help={t('pianoVoiceHelp')}>
          <VoiceSelect />
        </Row>
        {s.pianoVoice !== PANEL_VOICE && (
          <Row label={<>{t('pianoVoiceVol')} <b>{Math.round((s.pianoVoiceVol / 127) * 100)}%</b></>}>
            <input type="range" min={20} max={127} step={1} value={s.pianoVoiceVol}
              onChange={(e) => settings.set({ pianoVoiceVol: Number(e.target.value) })}
              onPointerUp={() => testVoice(settings.get().pianoVoice)} />
          </Row>
        )}
        <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <div className="small"><b>{t('voiceTest')}</b> <span className="muted">{t('voiceTestHelp')}</span></div>
          <div className="voice-grid">
            {PIANO_VOICES.map((v) => (
              <button key={v.program} className="btn small" onClick={() => testVoice(v.program)}>🔊 {s.lang === 'it' ? v.it : v.en}</button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
