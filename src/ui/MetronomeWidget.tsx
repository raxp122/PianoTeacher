import { useEffect, useMemo, useState } from 'react';
import { Metronome } from '../audio/metronome';
import { useT } from '../i18n';
import { createStore } from '../state/store';
import { Seg } from './controls';

const prefs = createStore('pt.metronome', { bpm: 80, beatsPerBar: 4, subdivide: false });

export function MetronomeWidget() {
  const t = useT();
  const p = prefs.use();
  const m = useMemo(() => new Metronome(), []);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(-1);

  useEffect(() => {
    m.bpm = p.bpm;
    m.beatsPerBar = p.beatsPerBar;
    m.subdivide = p.subdivide;
  }, [m, p]);
  useEffect(() => {
    m.onTick = setBeat;
    return () => m.stop();
  }, [m]);

  const toggle = () => {
    if (m.running) { m.stop(); setBeat(-1); setRunning(false); }
    else { m.start(); setRunning(true); }
  };

  return (
    <div className="metro">
      <button className={`btn ${running ? 'primary' : ''}`} onClick={toggle}>
        {running ? '■' : '▶'} {t('metronome')}
      </button>
      <div className="beat-dots" aria-hidden="true">
        {Array.from({ length: p.beatsPerBar }, (_, i) => <i key={i} className={i === beat ? (i === 0 ? 'on down' : 'on') : ''} />)}
      </div>
      <label className="speed">
        <input type="range" min={30} max={220} value={p.bpm} onChange={(e) => prefs.set({ bpm: Number(e.target.value) })} aria-label={t('bpm')} />
        <b>{p.bpm}</b><span className="muted small">{t('bpm')}</span>
      </label>
      <Seg value={p.beatsPerBar} onChange={(v) => prefs.set({ beatsPerBar: v })} options={[[2, '2/4'], [3, '3/4'], [4, '4/4'], [6, '6/8']]} />
    </div>
  );
}
