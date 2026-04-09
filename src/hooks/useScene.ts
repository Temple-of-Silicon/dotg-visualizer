import { useState, useEffect, useCallback } from 'react';
import { scenes, DEFAULT_SCENE } from '../scenes/registry';
import type { Scene } from '../scenes/types';

export function useScene() {
  const [sceneNumber, setSceneNumber] = useState(DEFAULT_SCENE);

  const switchScene = useCallback((n: number) => {
    if (scenes[n]) {
      setSceneNumber(n);
    }
  }, []);

  // Keyboard: 1-9 for scenes
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) {
        switchScene(n);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [switchScene]);

  const scene: Scene = scenes[sceneNumber] ?? scenes[DEFAULT_SCENE]!;

  return { scene, sceneNumber, switchScene };
}
