# DotG Visualizer

Real-time audio-reactive visualizer for **Daughter of the Goddess** DJ sets. WebGPU-powered terrain with IQ cosine palette coloring, designed for warehouse projector output.

## Stack

- **Three.js WebGPU** with **TSL** (Three Shading Language) for GPU shaders
- **React 19** + **Vite** for the app shell
- **DialKit** for live parameter tweaking
- **Web Audio API** for real-time FFT analysis (mic or file input)
- **Web MIDI** for scene switching via program change

## Architecture

```
src/
├── engine/
│   ├── TerrainScene.ts      ← Main WebGPU scene (active)
│   └── PaletteScene.ts      ← Standalone fullscreen palette shader (alternate)
├── audio/
│   ├── AudioEngine.ts       ← FFT analysis, mic/file input
│   └── bands.ts             ← Frequency band extraction (sub/bass/mid/high/presence/energy)
├── hooks/
│   ├── useAudio.ts          ← React hook for audio engine
│   ├── useMidi.ts           ← MIDI program change listener
│   └── useScene.ts          ← Scene registry + switching
├── overlay/
│   ├── LyricsOverlay.tsx    ← Animated lyrics display
│   ├── ControlBar.tsx       ← Source toggle + scene info
│   └── QrCorner.tsx         ← QR code with sub-bass pulse
├── scenes/
│   ├── registry.ts          ← 6 scene definitions (lyrics + palettes)
│   └── types.ts             ← Scene/Lyric/CosinePalette types
├── shaders/                 ← Legacy GLSL shaders (bentov field)
├── effects/                 ← Post-processing (currently unused)
└── App.tsx                  ← Root: wires DialKit, audio, terrain, overlays
```

## Terrain Shader

The terrain is a 500x500 subdivided plane displaced by a polar wave pattern:

1. **Mirror symmetry**: `sabs(x)` = `sqrt(x² + ε)` creates smooth 4-quadrant mirroring
2. **Polar coordinates**: `r = length(mirrored)`, `θ = atan(x, y)`
3. **Radial wave**: `d = wave(r * waveScale + time * waveSpeed)` where `wave(v) = (sin(v) + 1) * 0.5`
4. **Angle modulation**: `d += θ³ * 0.25 * angleMod` adds angular structure
5. **Height**: `wave(d) * audioStrength * 0.1` — smooth, bounded, audio-reactive
6. **Color**: IQ cosine palette `a + b * cos(2π(c·d + phase))` driven by the same `d`

The cosine palette phase animates per-channel (`phaseSpeed R/G/B`) for slowly shifting colors.

## DialKit Controls

All shader parameters are exposed to DialKit for live tweaking:

- **Palette**: brightness, contrast, osc, phase (RGB each) + phase speed per channel
- **Pattern**: strength, waveScale, waveSpeed, angleMod, metalness, roughness
- **Camera**: height, scrollSpeedX, scrollSpeedY

## Running

```bash
bun install
bun dev          # https://localhost:5173 (uses mkcert for local HTTPS)
bun run build    # Production build
```

Requires a WebGPU-capable browser (Chrome 113+, Edge 113+, or Firefox Nightly with flag).

## Scenes

6 narrative scenes matching the DotG tracklist, each with lyrics and (eventually) distinct cosine palette presets. Scene switching via MIDI program change or keyboard.

## Key Files to Know

| File | What it does |
|------|-------------|
| `src/engine/TerrainScene.ts` | All the shader logic lives here — elevation, normals, cosine palette, lighting |
| `src/App.tsx` | Wires DialKit params to TerrainScene uniforms each frame |
| `src/scenes/registry.ts` | Scene definitions (lyrics, palette presets) |
| `src/engine/PaletteScene.ts` | Alternate fullscreen 2D shader scene (not currently active) |
