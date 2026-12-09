import { useT } from '../i18n';

export function Exercises({ open }: { open: (id: string) => void }) {
  const t = useT();
  const items: { id: string; title: string; desc: string; soon?: boolean }[] = [
    { id: 'reading', title: t('readingTitle'), desc: t('readingDesc') },
    { id: 'intervals', title: t('exIntervals'), desc: t('exIntervalsDesc') },
    { id: 'chords', title: t('exChords'), desc: t('exChordsDesc') },
    { id: 'ear-intervals', title: t('exEar'), desc: t('exEarDesc') },
    { id: 'dictation', title: t('exDictation'), desc: t('exDictationDesc') },
    { id: 'technique', title: t('exTechnique'), desc: t('exTechniqueDesc') },
    { id: 'keys', title: t('exKeys'), desc: t('exKeysDesc') },
    { id: 'rhythm', title: t('exRhythm'), desc: t('exRhythmDesc') },
    { id: 'sight', title: t('exSight'), desc: t('exSightDesc') },
  ];
  return (
    <div className="container">
      <h1>{t('navExercises')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('exercisesSub')}</p>
      <div className="song-grid">
        {items.map((it) => (
          <div key={it.id} className="song-card" role="button" tabIndex={0} aria-disabled={it.soon}
            style={it.soon ? { opacity: 0.5, cursor: 'default' } : undefined}
            onClick={() => !it.soon && open(it.id)} onKeyDown={(e) => e.key === 'Enter' && !it.soon && open(it.id)}>
            <div className="song-title">{it.title}</div>
            <div className="muted small">{it.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
