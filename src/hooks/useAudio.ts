import { useEffect, useRef, useState, useCallback } from 'react';
import { AudioEngine, type AudioSource } from '../audio/AudioEngine';
import type { Bands } from '../audio/bands';
import { zeroBands } from '../audio/bands';

export function useAudio() {
  const engineRef = useRef<AudioEngine | null>(null);
  const bandsRef = useRef<Bands>(zeroBands());
  const [source, setSource] = useState<AudioSource>('mic');
  const [active, setActive] = useState(false);

  useEffect(() => {
    engineRef.current = new AudioEngine();
    return () => {
      engineRef.current?.stop();
    };
  }, []);

  const start = useCallback(async (src: AudioSource) => {
    if (!engineRef.current) return;
    await engineRef.current.start(src);
    setSource(src);
    setActive(true);
  }, []);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    setActive(false);
  }, []);

  const toggleSource = useCallback(async () => {
    const next = source === 'mic' ? 'system' : 'mic';
    await start(next);
  }, [source, start]);

  /** Call in useFrame — no React state updates */
  const update = useCallback(() => {
    engineRef.current?.update();
    const b = engineRef.current?.bands;
    if (b) {
      bandsRef.current.sub = b.sub;
      bandsRef.current.bass = b.bass;
      bandsRef.current.mid = b.mid;
      bandsRef.current.high = b.high;
      bandsRef.current.presence = b.presence;
      bandsRef.current.energy = b.energy;
    }
  }, []);

  return { bandsRef, source, active, start, stop, toggleSource, update };
}
