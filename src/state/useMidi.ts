import { useEffect, useState } from 'react';
import { midi, type MidiState } from '../input/midi';

export function useMidi(): MidiState {
  const [s, setS] = useState(midi.state);
  useEffect(() => {
    const off = midi.subscribe(setS);
    return () => { off(); };
  }, []);
  return s;
}
