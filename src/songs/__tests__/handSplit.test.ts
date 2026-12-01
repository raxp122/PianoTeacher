import { describe, expect, it } from 'vitest';
import { splitHands, handFromTrackName } from '../handSplit';

describe('splitHands', () => {
  it('splits a melody over a bass line', () => {
    const notes = [];
    for (let i = 0; i < 8; i++) {
      notes.push({ pitch: 36 + (i % 2) * 7, time: i * 0.5, duration: 0.5 });
      notes.push({ pitch: 72 + (i % 4), time: i * 0.5, duration: 0.5 });
    }
    notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
    const hands = splitHands(notes);
    notes.forEach((n, i) => expect(hands[i]).toBe(n.pitch < 60 ? 'L' : 'R'));
  });

  it('keeps a right-hand melody that dips below middle C in the right hand', () => {
    const melody = [67, 65, 64, 62, 60, 59, 57, 59, 60, 64, 67];
    const notes = melody.map((p, i) => ({ pitch: p, time: i * 0.25, duration: 0.25 }));
    // Low bass notes every bar
    notes.push({ pitch: 36, time: 0, duration: 1 }, { pitch: 41, time: 1, duration: 1 }, { pitch: 43, time: 2, duration: 1 });
    notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
    const hands = splitHands(notes);
    notes.forEach((n, i) => {
      if (n.pitch < 50) expect(hands[i]).toBe('L');
      else expect(hands[i]).toBe('R');
    });
  });

  it('splits a wide chord between hands', () => {
    const notes = [36, 43, 48, 64, 67, 72].map((p) => ({ pitch: p, time: 0, duration: 1 }));
    expect(splitHands(notes)).toEqual(['L', 'L', 'L', 'R', 'R', 'R']);
  });

  it('reads hands from track names', () => {
    expect(handFromTrackName('Piano Right Hand')).toBe('R');
    expect(handFromTrackName('Mano sinistra')).toBe('L');
    expect(handFromTrackName('Piano')).toBeNull();
  });
});
