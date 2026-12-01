import { useEffect, useState } from 'react';
import { mic, type MicState } from '../input/mic';

export function useMic(): MicState {
  const [s, setS] = useState(mic.state);
  useEffect(() => mic.subscribe(setS), []);
  return s;
}
