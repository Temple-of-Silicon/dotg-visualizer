import { useEffect, useRef, useState } from 'react';
import { MidiEngine } from '../audio/MidiEngine';

export function useMidi(onProgramChange: (pc: number) => void) {
  const engineRef = useRef<MidiEngine | null>(null);
  const callbackRef = useRef(onProgramChange);
  const [connected, setConnected] = useState(false);

  callbackRef.current = onProgramChange;

  useEffect(() => {
    const engine = new MidiEngine();
    engineRef.current = engine;
    engine.start((pc) => callbackRef.current(pc)).then(() => {
      setConnected(engine.connected);
    });
    return () => {
      engine.stop();
    };
  }, []);

  return { connected };
}
