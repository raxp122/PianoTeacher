import { useT } from '../i18n';

export function Exercises({ open }: { open: (id: string) => void }) {
  const t = useT();
  const items: { id: string; title: string; desc: string; soon?: boolean }[] = [
    { id: 'reading', title: t('readingTitle'), desc: t('readingDesc') },
    { id: 'intervals', title: t('exIntervals'), desc: t('soon'), soon: true },
    { id: 'chords', title: t('exChords'), desc: t('soon'), soon: true },
    { id: 'ear', title: t('exEar'), desc: t('soon'), soon: true },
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
