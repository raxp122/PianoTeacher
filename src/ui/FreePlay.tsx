import { chordDescription, chordLabel, detectChord, intervalName } from '../core/chords';
import { noteName, PIANO_MAX, PIANO_MIN } from '../core/notes';
import { useT } from '../i18n';
import { settings } from '../state/settings';
import { useHeld } from '../state/useHeld';
import { MetronomeWidget } from './MetronomeWidget';
import { RecordButton } from './RecordButton';
import { Stage } from './Stage';

export function FreePlay() {
  const t = useT();
  const s = settings.use();
  const { notes, pedal } = useHeld();
  const chord = detectChord(notes);
  let big = '';
  let desc = '';
  if (chord) {
    big = chordLabel(chord, s.naming);
    desc = chordDescription(chord, s.naming, s.lang);
  } else if (notes.length === 1) {
    big = noteName(notes[0], s.naming);
  } else if (notes.length === 2) {
    big = intervalName(notes[1] - notes[0], s.lang);
    desc = notes.map((n) => noteName(n, s.naming)).join(' – ');
  } else if (notes.length > 2) {
    big = '?';
  }
  return (
    <div className="free">
      <div className="free-info">
        <div className="chord-big">{big || <span className="muted" style={{ fontSize: 22, fontWeight: 500 }}>{t('noNotes')}</span>}</div>
        <div className="chord-desc">{desc}</div>
        <div className="held-notes">
          {notes.map((n) => <span key={n} className="pill">{noteName(n, s.naming)}</span>)}
        </div>
        <div style={{ marginTop: 12 }}>
          <span className={`pedal-ind ${pedal ? 'on' : ''}`}><i />{t('pedal')}</span>
        </div>
        <MetronomeWidget />
        <RecordButton />
        <p className="muted small" style={{ maxWidth: 560, margin: '16px auto 0' }}>{t('freeHint')}</p>
      </div>
      <div className="free-stage" style={{ display: 'flex' }}>
        <Stage range={[PIANO_MIN, PIANO_MAX]} naming={s.naming} labels={s.showKeyLabels} keyboardFraction={1} />
      </div>
    </div>
  );
}
