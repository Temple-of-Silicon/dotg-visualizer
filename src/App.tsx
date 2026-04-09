import { useCallback, useEffect, useRef, useState } from 'react';
import { DialRoot } from 'dialkit';
import { useDialKit } from 'dialkit';
import 'dialkit/styles.css';
import { TerrainScene } from './engine/TerrainScene';
import { useAudio } from './hooks/useAudio';
import { useMidi } from './hooks/useMidi';
import { useScene } from './hooks/useScene';
import { LyricsOverlay } from './overlay/LyricsOverlay';
import { QrCorner } from './overlay/QrCorner';
import { ControlBar } from './overlay/ControlBar';

function Visualizer() {
  const audio = useAudio();
  const { scene, sceneNumber, switchScene } = useScene();
  const midi = useMidi((pc) => switchScene(pc + 1));
  const [subLevel, setSubLevel] = useState(0);
  const [started, setStarted] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const terrainRef = useRef<TerrainScene | null>(null);

  // DialKit controls — single panel
  const dial = useDialKit('DotG', {
    terrain: {
      strength: [10, 1, 30, 0.5],
      positionFrequency: [0.175, 0.01, 1, 0.005],
      warpFrequency: [6, 0, 20, 0.1],
      warpStrength: [1, 0, 4, 0.05],
      noiseIterations: [3, 1, 8, 1],
      metalness: [0.2, 0, 1, 0.01],
      roughness: [0.5, 0, 1, 0.01],
    },
    camera: {
      height: [10, 1, 30, 0.5],
      distance: [8, 1, 30, 0.5],
      orbitSpeed: [0.05, 0, 0.5, 0.005],
      scrollSpeedX: [0.15, 0, 1, 0.01],
      scrollSpeedY: [0.08, 0, 1, 0.01],
    },
  });

  // Fullscreen toggle
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') {
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else {
          document.documentElement.requestFullscreen();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Init WebGPU terrain scene
  useEffect(() => {
    if (!started || !containerRef.current || terrainRef.current) return;

    const t = new TerrainScene(containerRef.current);
    terrainRef.current = t;

    return () => {
      t.dispose();
      terrainRef.current = null;
    };
  }, [started]);

  // Update palette when scene changes
  useEffect(() => {
    terrainRef.current?.setPalette(scene.palette);
  }, [scene.palette]);

  // Sync DialKit params to terrain engine every frame
  useEffect(() => {
    if (!started) return;
    const interval = setInterval(() => {
      audio.update();
      const bands = audio.bandsRef.current;
      const t = terrainRef.current;
      if (!t) return;

      t.updateBands(bands);
      setSubLevel(bands.sub);

      // Sync DialKit → terrain uniforms
      t.strength.value = dial.terrain.strength;
      t.positionFrequency.value = dial.terrain.positionFrequency;
      t.warpFrequency.value = dial.terrain.warpFrequency;
      t.warpStrength.value = dial.terrain.warpStrength;
      t.noiseIterations.value = dial.terrain.noiseIterations;
      t.metalness = dial.terrain.metalness;
      t.roughness = dial.terrain.roughness;

      // Sync camera params
      t.cameraHeight = dial.camera.height;
      t.cameraDistance = dial.camera.distance;
      t.orbitSpeed = dial.camera.orbitSpeed;
      t.scrollSpeedX = dial.camera.scrollSpeedX;
      t.scrollSpeedY = dial.camera.scrollSpeedY;
    }, 16);
    return () => clearInterval(interval);
  }, [started, audio, dial]);

  const handleStart = useCallback(async () => {
    await audio.start('mic');
    setStarted(true);
  }, [audio]);

  if (!started) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          background: '#0a0a0a',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          cursor: 'pointer',
        }}
        onClick={handleStart}
      >
        <span
          style={{
            fontFamily: "'Fraunces', serif",
            fontVariationSettings: "'WONK' 1, 'SOFT' 100",
            fontWeight: 300,
            fontSize: '2rem',
            color: '#f0e6d3',
          }}
        >
          Daughter of the Goddess
        </span>
        <span
          style={{
            fontFamily: "'Commit Mono', monospace",
            fontSize: '0.75rem',
            color: '#5a4a35',
            letterSpacing: '0.15em',
            textTransform: 'uppercase' as const,
          }}
        >
          click to begin
        </span>
      </div>
    );
  }

  return (
    <div style={{ width: '100vw', height: '100vh', background: '#0a0a0a' }}>
      <div
        ref={containerRef}
        style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0 }}
      />

      <LyricsOverlay lyrics={scene.lyrics} />
      <QrCorner subLevel={subLevel} />
      <ControlBar
        source={audio.source}
        onToggleSource={audio.toggleSource}
        sceneName={scene.name}
        sceneNumber={sceneNumber}
        midiConnected={midi.connected}
      />
    </div>
  );
}

export function App() {
  return (
    <>
      <DialRoot position="top-right" defaultOpen={false} productionEnabled />
      <Visualizer />
    </>
  );
}
