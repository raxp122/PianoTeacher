import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { inputBus } from '../input/bus';
import { reachName } from '../songs/handFit';
import { settings } from '../state/settings';
import { Row } from './controls';

/** Hand stretch settings, measured by holding the two farthest keys on the piano. */
export function HandReach() {
  const t = useT();
  const s = settings.use();
  const [measuring, setMeasuring] = useState<'L' | 'R' | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!measuring) return;
    let since = 0;
    let lastSpan = 0;
    const check = () => {
      const held = [...inputBus.held.keys()];
      const sp = held.length >= 2 ? Math.max(...held) - Math.min(...held) : 0;
      if (sp > 0 && sp === lastSpan) {
        if (performance.now() - since > 1000) {
          settings.set(measuring === 'L' ? { reachL: Math.min(19, sp) } : { reachR: Math.min(19, sp) });
          setMeasuring(null);
        }
      } else { since = performance.now(); lastSpan = sp; }
    };
    const id = window.setInterval(check, 100);
    timer.current = window.setTimeout(() => setMeasuring(null), 20000);
    return () => { clearInterval(id); if (timer.current) clearTimeout(timer.current); };
  }, [measuring]);

  const row = (hand: 'L' | 'R') => {
    const v = hand === 'L' ? s.reachL : s.reachR;
    return (
      <Row key={hand} label={<>{hand === 'L' ? t('handLeftReach') : t('handRightReach')} <b>{reachName(v, s.lang)}</b> <span className="muted small">({v} {t('reachSemitones')}, ≈ {Math.round((v * 16.5) / 12)} cm)</span></>}>
        <input type="range" min={9} max={19} step={1} value={v}
          onChange={(e) => settings.set(hand === 'L' ? { reachL: Number(e.target.value) } : { reachR: Number(e.target.value) })} />
        <button className={`btn ${measuring === hand ? 'primary' : ''}`} onClick={() => setMeasuring(measuring === hand ? null : hand)}>
          {measuring === hand ? t('reachHold') : t('reachMeasure')}
        </button>
      </Row>
    );
  };

  return (
    <>
      <h2>{t('handsTitle')}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{t('handsHelp')}</p>
      <div className="card">
        {row('L')}
        {row('R')}
      </div>
    </>
  );
}
