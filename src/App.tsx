import { useCallback, useEffect, useRef, useState } from 'react';
import { DialRoot } from 'dialkit';
import { useDialKit } from 'dialkit';
import 'dialkit/styles.css';
import { PaletteScene } from './engine/PaletteScene';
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
  const [started, setStarted] = useState(true);

  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PaletteScene | null>(null);

  // DialKit controls
  const dial = useDialKit('DotG', {
    palette: {
      brightnessR: [0.5, 0, 1, 0.01],
      brightnessG: [0.5, 0, 1, 0.01],
      brightnessB: [0.5, 0, 1, 0.01],
      contrastR: [0.5, 0, 1, 0.01],
      contrastG: [0.5, 0, 1, 0.01],
      contrastB: [0.5, 0, 1, 0.01],
      oscR: [1.0, 0, 4, 0.01],
      oscG: [1.0, 0, 4, 0.01],
      oscB: [1.0, 0, 4, 0.01],
      phaseR: [0.0, 0, 1, 0.01],
      phaseG: [0.33, 0, 1, 0.01],
      phaseB: [0.67, 0, 1, 0.01],
    },
    pattern: {
      waveScale: [30, 1, 100, 0.5],
      waveSpeed: [-0.5, -5, 5, 0.05],
      angleMod: [90, 0, 200, 1],
      patternScale: [20, 1, 60, 0.5],
      phaseSpeedR: [0.0, -1, 1, 0.005],
      phaseSpeedG: [-0.125, -1, 1, 0.005],
      phaseSpeedB: [0.125, -1, 1, 0.005],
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

  // Init WebGPU scene
  useEffect(() => {
    if (!started || !containerRef.current || sceneRef.current) return;

    const s = new PaletteScene(containerRef.current);
    sceneRef.current = s;

    return () => {
      s.dispose();
      sceneRef.current = null;
    };
  }, [started]);

  // Sync DialKit params every frame
  useEffect(() => {
    if (!started) return;
    const interval = setInterval(() => {
      audio.update();
      const bands = audio.bandsRef.current;
      const s = sceneRef.current;
      if (!s) return;

      s.updateBands(bands);
      setSubLevel(bands.sub);

      // Palette
      s.brightness.value.set(dial.palette.brightnessR, dial.palette.brightnessG, dial.palette.brightnessB);
      s.contrast.value.set(dial.palette.contrastR, dial.palette.contrastG, dial.palette.contrastB);
      s.osc.value.set(dial.palette.oscR, dial.palette.oscG, dial.palette.oscB);
      s.phase.value.set(dial.palette.phaseR, dial.palette.phaseG, dial.palette.phaseB);

      // Pattern
      s.waveScale.value = dial.pattern.waveScale;
      s.waveSpeed.value = dial.pattern.waveSpeed;
      s.angleMod.value = dial.pattern.angleMod;
      s.patternScale.value = dial.pattern.patternScale;
      s.phaseSpeedR.value = dial.pattern.phaseSpeedR;
      s.phaseSpeedG.value = dial.pattern.phaseSpeedG;
      s.phaseSpeedB.value = dial.pattern.phaseSpeedB;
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
          background: '#1a1a2e',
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
            color: '#e0d8f0',
          }}
        >
          Daughter of the Goddess
        </span>
        <span
          style={{
            fontFamily: "'Commit Mono', monospace",
            fontSize: '0.75rem',
            color: '#4a4464',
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
