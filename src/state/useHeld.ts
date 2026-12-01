import { useEffect, useState } from 'react';
import { inputBus } from '../input/bus';

/** Re-renders on every input event; returns held pitches (sorted) and pedal. */
export function useHeld() {
  const [snap, setSnap] = useState(() => ({ notes: [...inputBus.held.keys()].sort((a, b) => a - b), pedal: inputBus.pedalDown }));
  useEffect(
    () => inputBus.subscribe(() => setSnap({ notes: [...inputBus.held.keys()].sort((a, b) => a - b), pedal: inputBus.pedalDown })),
    [],
  );
  return snap;
}
