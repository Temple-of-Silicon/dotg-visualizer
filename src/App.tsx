import { useCallback, useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { BentovField } from './scenes/BentovField';
import { PostProcessing } from './effects/PostProcessing';
import { useAudio } from './hooks/useAudio';
import { useMidi } from './hooks/useMidi';
import { useScene } from './hooks/useScene';
import { LyricsOverlay } from './overlay/LyricsOverlay';
import { QrCorner } from './overlay/QrCorner';
import { ControlBar } from './overlay/ControlBar';

export function App() {
  const audio = useAudio();
  const { scene, sceneNumber, switchScene } = useScene();
  const midi = useMidi((pc) => switchScene(pc + 1));
  const [subLevel, setSubLevel] = useState(0);
  const [started, setStarted] = useState(false);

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

  // Poll sub level for QR breathing (low frequency, DOM update)
  useEffect(() => {
    if (!started) return;
    const interval = setInterval(() => {
      setSubLevel(audio.bandsRef.current.sub);
    }, 100);
    return () => clearInterval(interval);
  }, [started, audio.bandsRef]);

  // Audio update function — called each frame inside Canvas
  const audioUpdate = audio.update;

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
      <Canvas
        gl={{ antialias: false, alpha: false }}
        dpr={Math.min(window.devicePixelRatio, 2)}
        frameloop="always"
      >
        <color attach="background" args={['#0a0a0a']} />
        <AudioUpdater update={audioUpdate} />
        <BentovField bandsRef={audio.bandsRef} palette={scene.palette} />
        <PostProcessing bandsRef={audio.bandsRef} />
      </Canvas>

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

/** Tiny component that calls audio.update() inside the R3F render loop */
function AudioUpdater({ update }: { update: () => void }) {
  useFrame(() => {
    update();
  });
  return null;
}
