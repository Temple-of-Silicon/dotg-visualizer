import { useCallback, useEffect, useRef, useState } from "react";
import { DialRoot } from "dialkit";
import { useDialKit } from "dialkit";
import "dialkit/styles.css";
import { TerrainScene } from "./engine/TerrainScene";
import { useAudio } from "./hooks/useAudio";
import { useMidi } from "./hooks/useMidi";
import { useScene } from "./hooks/useScene";
import { LyricsOverlay } from "./overlay/LyricsOverlay";
import { QrCorner } from "./overlay/QrCorner";
import { ControlBar } from "./overlay/ControlBar";

function Visualizer() {
  const audio = useAudio();
  const { scene, sceneNumber, switchScene } = useScene();
  const midi = useMidi((pc) => switchScene(pc + 1));
  const [subLevel, setSubLevel] = useState(0);
  const [started, setStarted] = useState(true);

  const containerRef = useRef<HTMLDivElement>(null);
  const terrainRef = useRef<TerrainScene | null>(null);

  // DialKit controls
  const dial = useDialKit("DotG", {
    palette: {
      brightnessR: [0.5, 0, 1, 0.01],
      brightnessG: [0.5, 0, 1, 0.01],
      brightnessB: [0.5, 0, 1, 0.01],
      contrastR: [0.43, 0, 1, 0.01],
      contrastG: [0.26, 0, 1, 0.01],
      contrastB: [0.82, 0, 1, 0.01],
      oscR: [0, 0, 4, 0.01],
      oscG: [0.3, 0, 4, 0.01],
      oscB: [0.6, 0, 4, 0.01],
      phaseR: [0, 0, 1, 0.01],
      phaseG: [0.31, 0, 1, 0.01],
      phaseB: [0.69, 0, 1, 0.01],
      phaseSpeedR: [0.0, -1, 1, 0.005],
      phaseSpeedG: [-0.125, -1, 1, 0.005],
      phaseSpeedB: [0.125, -1, 1, 0.005],
    },
    pattern: {
      strength: [10, 1, 30, 0.5],
      waveScale: [9.5, 1, 40, 0.5],
      waveSpeed: [-2.95, -5, 5, 0.05],
      angleMod: [25, 0, 200, 0.5],
      metalness: [0, 0, 1, 0.01],
      roughness: [0, 0, 1, 0.01],
    },
    camera: {
      height: [15, 3, 40, 0.5],
      scrollSpeedX: [0.15, 0, 1, 0.01],
      scrollSpeedY: [0.08, 0, 1, 0.01],
    },
    bloom: {
      strength: [0.4, 0, 3, 0.05],
      threshold: [0.1, 0, 1, 0.01],
      radius: [0.85, 0, 1, 0.01],
    },
    crt: {
      intensity: [0.5, 0, 1, 0.01],
      maskSize: [4, 1, 12, 0.5],
      scanlines: [0.15, 0, 0.5, 0.01],
      curvature: [0.04, 0, 0.15, 0.005],
      vignette: [0.4, 0, 2, 0.05],
    },
    audioReact: {
      subStrength: [8, 0, 20, 0.5],
      bassStrength: [5, 0, 20, 0.5],
      bassCamDip: [3, 0, 10, 0.5],
      midWaveScale: [4, 0, 15, 0.5],
      midPhaseB: [0.3, 0, 1, 0.05],
      highAngleMod: [15, 0, 50, 1],
      highPhaseR: [0.5, 0, 2, 0.05],
      highScanlines: [0.1, 0, 0.3, 0.01],
      presPhaseG: [0.4, 0, 2, 0.05],
      presCrt: [0.2, 0, 1, 0.05],
      energyContrast: [0.3, 0, 1, 0.05],
      energyBloom: [0.6, 0, 2, 0.05],
      energyScroll: [0.1, 0, 0.5, 0.01],
    },
  });

  // Fullscreen toggle
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else {
          document.documentElement.requestFullscreen();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Init WebGPU terrain scene + auto-start audio
  useEffect(() => {
    if (!started || !containerRef.current || terrainRef.current) return;

    const t = new TerrainScene(containerRef.current);
    terrainRef.current = t;

    // Auto-start mic since splash screen is bypassed
    audio.start("mic").catch(() => {
      /* user denied mic — visuals still work, just no reactivity */
    });

    return () => {
      t.dispose();
      terrainRef.current = null;
    };
  }, [started]);

  // Sync DialKit params every frame
  useEffect(() => {
    if (!started) return;
    const interval = setInterval(() => {
      audio.update();
      const bands = audio.bandsRef.current;
      const t = terrainRef.current;
      if (!t) return;

      t.updateBands(bands);
      setSubLevel(bands.sub);

      const { sub, bass, mid, high, presence, energy } = bands;

      const ar = dial.audioReact;

      // Palette — high freqs shimmer the phase speeds, energy boosts contrast
      t.palA.value.set(
        dial.palette.brightnessR,
        dial.palette.brightnessG,
        dial.palette.brightnessB,
      );
      t.palB.value.set(
        dial.palette.contrastR + energy * ar.energyContrast,
        dial.palette.contrastG + energy * ar.energyContrast,
        dial.palette.contrastB + energy * ar.energyContrast,
      );
      t.palC.value.set(dial.palette.oscR, dial.palette.oscG, dial.palette.oscB);
      t.palD.value.set(
        dial.palette.phaseR,
        dial.palette.phaseG,
        dial.palette.phaseB,
      );
      t.phaseSpeedR.value = dial.palette.phaseSpeedR + high * ar.highPhaseR;
      t.phaseSpeedG.value = dial.palette.phaseSpeedG + presence * ar.presPhaseG;
      t.phaseSpeedB.value = dial.palette.phaseSpeedB + mid * ar.midPhaseB;

      // Pattern — sub/bass pump strength, mid shifts the wave complexity
      t.strength.value =
        dial.pattern.strength + sub * ar.subStrength + bass * ar.bassStrength;
      t.waveScale.value = dial.pattern.waveScale + mid * ar.midWaveScale;
      t.waveSpeed.value = dial.pattern.waveSpeed;
      t.angleMod.value = dial.pattern.angleMod + high * ar.highAngleMod;
      t.metalness = dial.pattern.metalness;
      t.roughness = dial.pattern.roughness;

      // Camera — bass drops pull the camera closer
      t.cameraHeight = dial.camera.height - bass * ar.bassCamDip;
      t.scrollSpeedX = dial.camera.scrollSpeedX + energy * ar.energyScroll;
      t.scrollSpeedY = dial.camera.scrollSpeedY + energy * ar.energyScroll;

      // Bloom — energy drives glow
      t.bloomStrength.value = dial.bloom.strength + energy * ar.energyBloom;
      t.bloomThreshold.value = dial.bloom.threshold;
      t.bloomRadius.value = dial.bloom.radius;

      // CRT — presence adds static texture
      t.crtIntensity.value = dial.crt.intensity + presence * ar.presCrt;
      t.crtMaskSize.value = dial.crt.maskSize;
      t.crtScanlines.value = dial.crt.scanlines + high * ar.highScanlines;
      t.crtCurvature.value = dial.crt.curvature;
      t.crtVignette.value = dial.crt.vignette;
    }, 16);
    return () => clearInterval(interval);
  }, [started, audio, dial]);

  const handleStart = useCallback(async () => {
    await audio.start("mic");
    setStarted(true);
  }, [audio]);

  if (!started) {
    return (
      <div
        style={{
          width: "100vw",
          height: "100vh",
          background: "#1a1a2e",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          cursor: "pointer",
        }}
        onClick={handleStart}
      >
        <span
          style={{
            fontFamily: "'Fraunces', serif",
            fontVariationSettings: "'WONK' 1, 'SOFT' 100",
            fontWeight: 300,
            fontSize: "2rem",
            color: "#e0d8f0",
          }}
        >
          Daughter of the Goddess
        </span>
        <span
          style={{
            fontFamily: "'Commit Mono', monospace",
            fontSize: "0.75rem",
            color: "#4a4464",
            letterSpacing: "0.15em",
            textTransform: "uppercase" as const,
          }}
        >
          click to begin
        </span>
      </div>
    );
  }

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#0a0a0a" }}>
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          position: "absolute",
          top: 0,
          left: 0,
        }}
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
