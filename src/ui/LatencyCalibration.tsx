import { useEffect, useRef, useState } from 'react';
import { synth } from '../audio/synth';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { estimateLatency, type LatencyResult } from '../practice/latency';
import { settings } from '../state/settings';
import { Row } from './controls';

const BPM = 90;
const COUNT_IN = 4;
const BEATS = 12;

/**
 * Tap-along test: the app clicks, you play any key on each click; the median
 * delay becomes the input latency compensation used in practice and rhythm.
 */
export function LatencyCalibration() {
  const t = useT();
  const s = settings.use();
  const [phase, setPhase] = useState<'idle' | 'count' | 'run'>('idle');
  const [beat, setBeat] = useState(0);
  const [result, setResult] = useState<LatencyResult | null | undefined>(undefined);
  const taps = useRef<number[]>([]);
  const timers = useRef<number[]>([]);
  const running = useRef(false);

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => { clear(); running.current = false; }, []);
  useEffect(() => inputBus.subscribe((e) => {
    if (running.current && e.type === 'noteon') taps.current.push(e.time);
  }), []);

  const start = () => {
    clear();
    synth.unlock();
    const period = 60000 / BPM;
    const a0 = synth.currentTime + 0.2;
    const perf0 = performance.now() + 200;
    const clicks: number[] = [];
    for (let k = 0; k < COUNT_IN + BEATS; k++) {
      synth.click(k < COUNT_IN ? 0 : 1, a0 + (k * period) / 1000);
      const at = perf0 + k * period;
      if (k >= COUNT_IN) clicks.push(at);
      timers.current.push(window.setTimeout(() => {
        setBeat(k);
        setPhase(k < COUNT_IN ? 'count' : 'run');
      }, at - performance.now()));
    }
    taps.current = [];
    running.current = true;
    setResult(undefined);
    setPhase('count');
    timers.current.push(window.setTimeout(() => {
      running.current = false;
      setPhase('idle');
      setResult(estimateLatency(clicks, taps.current, period));
    }, perf0 + (COUNT_IN + BEATS) * period - performance.now()));
  };

  const stop = () => { clear(); running.current = false; setPhase('idle'); };

  return (
    <>
      <Row label={<>{t('latency')} <b>{s.inputLatencyMs} ms</b></>} help={t('latencyHelp')}>
        <input type="range" min={-50} max={250} step={5} value={s.inputLatencyMs}
          onChange={(e) => settings.set({ inputLatencyMs: Number(e.target.value) })} />
        <button className={`btn ${phase === 'idle' ? 'primary' : ''}`} onClick={phase === 'idle' ? start : stop}>
          {phase === 'idle' ? t('latencyStart') : t('stop')}
        </button>
      </Row>
      {phase !== 'idle' && (
        <div className="notice" style={{ margin: '0 0 10px' }}>
          {phase === 'count' ? t('latencyListen') : t('latencyPlay')}{' '}
          <span className="muted">{phase === 'run' ? `${beat - COUNT_IN + 1} / ${BEATS}` : `${beat + 1} / ${COUNT_IN}`}</span>
        </div>
      )}
      {phase === 'idle' && result === null && <div className="notice" style={{ margin: '0 0 10px' }}>{t('latencyFailed')}</div>}
      {phase === 'idle' && result && (
        <div className="notice" style={{ margin: '0 0 10px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>
            {t('latencyResult')} <b>{result.ms} ms</b> <span className="muted">(±{result.spreadMs} ms, {result.count}/{BEATS})</span>
            {result.spreadMs > 40 && <> · {t('latencyUnsteady')}</>}
          </span>
          <button className="btn primary" onClick={() => { settings.set({ inputLatencyMs: Math.max(-50, Math.min(250, Math.round(result.ms / 5) * 5)) }); setResult(undefined); }}>
            {t('latencyApply')}
          </button>
        </div>
      )}
    </>
  );
}
