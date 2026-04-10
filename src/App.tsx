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
  const audioAccum = useRef({ phase: 0, scrollX: 0, scrollY: 0 });

  // DialKit controls
  const dial = useDialKit("DotG", {
    palette: {
      brightnessR: [0.5, 0, 1, 0.01],
      brightnessG: [0.5, 0, 1, 0.01],
      brightnessB: [0.5, 0, 1, 0.01],
      contrastR: [0.43, 0, 1, 0.01],
      contrastG: [0.46, 0, 1, 0.01],
      contrastB: [0.81, 0, 1, 0.01],
      oscR: [1.28, 0, 4, 0.01],
      oscG: [0.95, 0, 4, 0.01],
      oscB: [0.75, 0, 4, 0.01],
      phaseR: [0, 0, 1, 0.01],
      phaseG: [0.31, 0, 1, 0.01],
      phaseB: [0.71, 0, 1, 0.01],
      phaseSpeedR: [0.0, -1, 1, 0.005],
      phaseSpeedG: [-0.125, -1, 1, 0.005],
      phaseSpeedB: [0.125, -1, 1, 0.005],
    },
    pattern: {
      strength: [3, 1, 30, 0.5],
      waveScale: [8, 1, 40, 0.5],
      waveSpeed: [0.05, -5, 5, 0.05],
      angleMod: [90, 0, 200, 0.5],
      metalness: [0.21, 0, 1, 0.01],
      roughness: [0.04, 0, 1, 0.01],
    },
    camera: {
      height: [15, 3, 40, 0.5],
      scrollSpeedX: [0.15, 0, 1, 0.01],
      scrollSpeedY: [0.08, 0, 1, 0.01],
    },
    geometry: {
      type: [1, 0, 2, 1],
    },
    bloom: {
      strength: [1.9, 0, 3, 0.05],
      threshold: [0.61, 0, 1, 0.01],
      radius: [0.85, 0, 1, 0.01],
    },
    crt: {
      intensity: [0.57, 0, 1, 0.01],
      maskSize: [5, 1, 12, 0.5],
      scanlines: [0.15, 0, 0.5, 0.01],
      curvature: [0.04, 0, 0.15, 0.005],
      vignette: [0.4, 0, 2, 0.05],
    },
    audioReact: {
      subStrength: [8, 0, 20, 0.5],
      bassStrength: [5, 0, 20, 0.5],
      phaseAccum: [0.4, 0, 2, 0.05],
      scrollXAccum: [0, 0, 2, 0.05],
      scrollYAccum: [0, 0, 2, 0.05],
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

      const { sub, bass, energy } = bands;
      const ar = dial.audioReact;
      const dt = 16 / 1000; // ~60fps frame time
      const acc = audioAccum.current;

      // Audio accumulators — energy integrates over time, not per-frame
      acc.phase += energy * ar.phaseAccum * dt;
      acc.scrollX += energy * ar.scrollXAccum * dt;
      acc.scrollY += bass * ar.scrollYAccum * dt;

      // Palette — base from dials, phase offset accumulated from audio
      t.palA.value.set(
        dial.palette.brightnessR,
        dial.palette.brightnessG,
        dial.palette.brightnessB,
      );
      t.palB.value.set(
        dial.palette.contrastR,
        dial.palette.contrastG,
        dial.palette.contrastB,
      );
      t.palC.value.set(dial.palette.oscR, dial.palette.oscG, dial.palette.oscB);
      t.palD.value.set(
        dial.palette.phaseR + acc.phase,
        dial.palette.phaseG + acc.phase * 0.7,
        dial.palette.phaseB + acc.phase * 1.3,
      );
      t.phaseSpeedR.value = dial.palette.phaseSpeedR;
      t.phaseSpeedG.value = dial.palette.phaseSpeedG;
      t.phaseSpeedB.value = dial.palette.phaseSpeedB;

      // Pattern — sub/bass pump strength, everything else from dials
      t.strength.value =
        dial.pattern.strength + sub * ar.subStrength + bass * ar.bassStrength;
      t.waveScale.value = dial.pattern.waveScale;
      t.waveSpeed.value = dial.pattern.waveSpeed;
      t.angleMod.value = dial.pattern.angleMod;
      t.metalness = dial.pattern.metalness;
      t.roughness = dial.pattern.roughness;

      // Camera — scroll offset accumulated from audio
      t.cameraHeight = dial.camera.height;
      t.scrollSpeedX = dial.camera.scrollSpeedX + acc.scrollX;
      t.scrollSpeedY = dial.camera.scrollSpeedY + acc.scrollY;

      // Bloom
      t.bloomStrength.value = dial.bloom.strength;
      t.bloomThreshold.value = dial.bloom.threshold;
      t.bloomRadius.value = dial.bloom.radius;

      // Geometry
      t.geometryType = dial.geometry.type;

      // CRT
      t.crtIntensity.value = dial.crt.intensity;
      t.crtMaskSize.value = dial.crt.maskSize;
      t.crtScanlines.value = dial.crt.scanlines;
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

      <LyricsOverlay lyrics={scene.lyrics} terrainRef={terrainRef} />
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
