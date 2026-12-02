import { BOTTOM_LINE, diatonic, type Clef, type WrittenNote } from '../theory/reading';
import { signatureSteps } from '../theory/keys';

interface Props {
  clef: Clef;
  note: WrittenNote | null;
  /** Several notes: drawn as a chord (same time) or melodically (side by side). */
  notes?: WrittenNote[];
  layout?: 'chord' | 'melodic';
  /** Key signature: n sharps (n > 0) or flats (n < 0), drawn after the clef. */
  keySig?: number;
  /** Colour state of the note head. */
  state?: 'idle' | 'ok' | 'bad';
  /** A wrongly played note shown faintly (same clef). */
  ghost?: WrittenNote | null;
}

const S = 14; // distance between staff lines (px)

/** Single staff with clef and one note (SVG, scales with its container). */
export function Staff({ clef, note, notes, layout = 'chord', state = 'idle', ghost, keySig = 0 }: Props) {
  const width = 260;
  const top = 5 * S; // room for ledger lines above
  const height = top + 4 * S + 5 * S;
  const bottomY = top + 4 * S;
  const yOf = (n: WrittenNote) => bottomY - ((diatonic(n) - BOTTOM_LINE[clef]) * S) / 2;
  const x = 168;
  const color = state === 'ok' ? 'var(--ok)' : state === 'bad' ? 'var(--bad)' : 'var(--text)';

  const ledgers = (n: WrittenNote, cx: number) => {
    const d = diatonic(n) - BOTTOM_LINE[clef];
    const out: number[] = [];
    for (let k = -2; k >= d; k -= 2) out.push(bottomY - (k * S) / 2);
    for (let k = 10; k <= d; k += 2) out.push(bottomY - (k * S) / 2);
    return out.map((y, i) => <line key={i} x1={cx - 16} x2={cx + 16} y1={y} y2={y} stroke="var(--text)" strokeWidth={1.4} />);
  };

  const head = (n: WrittenNote, cx: number, fill: string, opacity = 1) => {
    const y = yOf(n);
    const d = diatonic(n) - BOTTOM_LINE[clef];
    const stemUp = d < 4;
    return (
      <g opacity={opacity}>
        {ledgers(n, cx)}
        {n.acc && (
          <text x={cx - 24} y={y + 7} fontSize={S * 1.6} textAnchor="middle" fill={fill} fontFamily="serif">
            {n.acc === '#' ? '♯' : '♭'}
          </text>
        )}
        <ellipse cx={cx} cy={y} rx={S * 0.62} ry={S * 0.44} transform={`rotate(-20 ${cx} ${y})`} fill={fill} />
        <line
          x1={stemUp ? cx + S * 0.56 : cx - S * 0.56}
          x2={stemUp ? cx + S * 0.56 : cx - S * 0.56}
          y1={y}
          y2={stemUp ? y - S * 3.4 : y + S * 3.4}
          stroke={fill}
          strokeWidth={1.6}
        />
      </g>
    );
  };

  /** Stacked chord: one stem, seconds displaced, accidentals staggered. */
  const chord = (ns: WrittenNote[]) => {
    const sorted = [...ns].sort((a, b) => diatonic(a) - diatonic(b));
    const mid = sorted.reduce((a, n) => a + diatonic(n) - BOTTOM_LINE[clef], 0) / sorted.length;
    const stemUp = mid < 4;
    const xs = sorted.map(() => x);
    for (let i = 1; i < sorted.length; i++) {
      if (diatonic(sorted[i]) - diatonic(sorted[i - 1]) === 1 && xs[i - 1] === x) xs[i] = x + S * 1.2;
    }
    const ys = sorted.map(yOf);
    const stemX = stemUp ? x + S * 0.56 : x - S * 0.56;
    let acc = 0;
    return (
      <g>
        {sorted.map((n, i) => <g key={`l${i}`}>{ledgers(n, xs[i])}</g>)}
        {[...sorted].reverse().map((n, ri) => {
          if (!n.acc) return null;
          const i = sorted.length - 1 - ri;
          const ax = x - 24 - (acc++ % 2) * 16;
          return <text key={`a${i}`} x={ax} y={ys[i] + 7} fontSize={S * 1.6} textAnchor="middle" fill={color} fontFamily="serif">{n.acc === '#' ? '♯' : '♭'}</text>;
        })}
        {sorted.map((_, i) => (
          <ellipse key={`h${i}`} cx={xs[i]} cy={ys[i]} rx={S * 0.62} ry={S * 0.44} transform={`rotate(-20 ${xs[i]} ${ys[i]})`} fill={color} />
        ))}
        <line x1={stemX} x2={stemX} y1={stemUp ? ys[0] : ys[ys.length - 1]} y2={stemUp ? ys[ys.length - 1] - S * 3.4 : ys[0] + S * 3.4} stroke={color} strokeWidth={1.6} />
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="staff" role="img" aria-label="staff">
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} x1={8} x2={width - 8} y1={top + i * S} y2={top + i * S} stroke="var(--muted)" strokeWidth={1.2} />
      ))}
      {clef === 'treble' ? (
        <text x={14} y={bottomY + S * 0.95} fontSize={S * 6.3} fill="var(--text)" fontFamily="'Bravura', 'Noto Music', 'Apple Symbols', 'Segoe UI Symbol', serif">𝄞</text>
      ) : (
        <text x={16} y={top + S * 2.6} fontSize={S * 3.6} fill="var(--text)" fontFamily="'Bravura', 'Noto Music', 'Apple Symbols', 'Segoe UI Symbol', serif">𝄢</text>
      )}
      {signatureSteps(keySig, clef).map((st, i) => (
        <text key={`ks${i}`} x={64 + i * 12} y={bottomY - (st * S) / 2 + (keySig > 0 ? 6 : 4)} fontSize={S * 1.75}
          textAnchor="middle" fill="var(--text)" fontFamily="serif">{keySig > 0 ? '♯' : '♭'}</text>
      ))}
      {ghost && head(ghost, x + 46, 'var(--bad)', 0.45)}
      {note && head(note, x, color)}
      {notes && layout === 'melodic' && notes.map((n, i) => <g key={i}>{head(n, x - 30 + i * 60, color)}</g>)}
      {notes && layout === 'chord' && chord(notes)}
    </svg>
  );
}
