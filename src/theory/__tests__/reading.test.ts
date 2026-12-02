import { describe, expect, it } from 'vitest';
import { buildDeck, diatonic, grade, isAnswer, noteToPitch, pickCard, type CardStat } from '../reading';

describe('note reading', () => {
  it('converts written notes to pitches', () => {
    expect(noteToPitch({ letter: 'C', acc: '', octave: 4 })).toBe(60);
    expect(noteToPitch({ letter: 'F', acc: '#', octave: 3 })).toBe(54);
    expect(noteToPitch({ letter: 'B', acc: 'b', octave: 2 })).toBe(46);
    expect(diatonic({ letter: 'E', acc: '', octave: 4 }) - diatonic({ letter: 'C', acc: '', octave: 4 })).toBe(2);
  });

  it('builds decks for the staff range', () => {
    const treble = buildDeck({ clefs: ['treble'], ledger: 0, accidentals: false });
    expect(treble.map((c) => c.id)).toEqual(
      ['D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5'].map((n) => `treble:${n}`),
    );
    const bass = buildDeck({ clefs: ['bass'], ledger: 1, accidentals: false });
    expect(bass[0].id).toBe('bass:D2');
    expect(bass[bass.length - 1].id).toBe('bass:D4');
    expect(buildDeck({ clefs: ['treble'], ledger: 0, accidentals: true }).some((c) => c.id === 'treble:E#4')).toBe(false);
  });

  it('prefers weak cards and never repeats the last one', () => {
    const deck = buildDeck({ clefs: ['treble'], ledger: 0, accidentals: false });
    const stats: Record<string, CardStat> = {};
    for (const c of deck) stats[c.id] = { box: 5, seen: 5, correct: 5, totalMs: 5000, last: 0 };
    stats['treble:F4'].box = 1;
    let f4 = 0;
    let rnd = 0.123;
    for (let i = 0; i < 400; i++) {
      rnd = (rnd * 9301 + 49297) % 233280 / 233280;
      const r = rnd;
      if (pickCard(deck, stats, null, () => r).id === 'treble:F4') f4++;
    }
    expect(f4).toBeGreaterThan(100); // 8 vs 0.5 weight -> very frequent
    expect(pickCard(deck, stats, 'treble:F4', () => 0.0001).id).not.toBe('treble:F4');
  });

  it('grades answers', () => {
    let s = grade(undefined, true, 1000);
    expect(s.box).toBe(2);
    s = grade(s, true, 4000);
    expect(s.box).toBe(2.5);
    s = grade(s, false, 0);
    expect(s.box).toBe(1);
    expect(s.seen).toBe(3);
  });

  it('checks answers with or without octave', () => {
    const c = { id: 'x', clef: 'treble' as const, note: { letter: 'A' as const, acc: '' as const, octave: 4 } };
    expect(isAnswer(c, 69, false)).toBe(true);
    expect(isAnswer(c, 57, false)).toBe(false);
    expect(isAnswer(c, 57, true)).toBe(true);
  });
});
