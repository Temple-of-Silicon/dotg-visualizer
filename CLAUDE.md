# CLAUDE.md

## Project

DotG Visualizer — real-time audio-reactive WebGPU terrain for Daughter of the Goddess DJ sets.

## Commands

- `bun dev` — start dev server (HTTPS on localhost:5173)
- `bun run build` — production build (runs tsc then vite build)
- `npx tsc --noEmit` — type-check without building

## Tech Stack

- Three.js WebGPU + TSL (Three Shading Language) — NOT React Three Fiber for the main scene
- React 19, Vite, TypeScript (strict)
- DialKit for live param tweaking
- Web Audio API (FFT), Web MIDI

## Key Architecture Decisions

- **TSL over GLSL**: Shaders are written in TypeScript via TSL node graph, not GLSL/WGSL strings. Use `Fn()`, `uniform()`, `varying()`, method chaining (`.sin()`, `.cos()`, `.mul()`, etc).
- **Single d value**: The same `d` value from `computeD()` drives both terrain height (`wave(d)`) and color (`cosinePalette(d)`). This keeps displacement and color perfectly aligned.
- **IQ Cosine Palette**: Color is `a + b * cos(2π(c·t + d))` where a=brightness, b=contrast, c=osc, d=phase. Each is a vec3 (RGB). Phase animates per-channel via phaseSpeed uniforms.
- **Smooth abs**: Mirror symmetry uses `sqrt(x² + 0.001)` instead of `abs(x)` to avoid derivative discontinuity at the mirror seam in 3D.
- **No water plane**: Removed — was causing dark troughs. Height is always positive via `wave(d)`.
- **PaletteScene.ts exists but is not active**: It's an alternate fullscreen 2D shader. TerrainScene.ts is what App.tsx uses.

## Conventions

- Uniforms exposed to DialKit are public properties on TerrainScene
- Private uniforms (audio bands) are set via `updateBands()`
- Scene palette presets exist in registry.ts but are NOT currently wired up (removed during iteration)
- The splash screen is bypassed (`started` defaults to `true`)
- Dev server uses HTTPS (mkcert) — use `--ignore-https-errors` with agent-browser

## File Layout

- `src/engine/TerrainScene.ts` — THE main file. All shader logic (elevation, normals, palette, lighting)
- `src/App.tsx` — Wires DialKit → TerrainScene uniforms, manages audio/MIDI/overlays
- `src/scenes/registry.ts` — 6 scene definitions with lyrics (palette presets TBD)
- `src/scenes/types.ts` — CosinePalette type definition
- `src/engine/PaletteScene.ts` — Alternate 2D fullscreen shader (inactive)

## Current Defaults (from DialKit)

Palette: brightness=[0.5,0.5,0.5], contrast=[0.43,0.26,0.82], osc=[0,0.3,0.6], phase=[0,0.31,0.69]
Pattern: strength=10, waveScale=9.5, waveSpeed=-2.95, angleMod=25, metalness=0, roughness=0
Camera: height=15, scrollSpeedX=0.15, scrollSpeedY=0.08

## TSL Tips

- `cos()` function only works on floats — for vec3, extract components: `vec3(phase.x.cos(), phase.y.cos(), phase.z.cos())`
- `atan(y, x)` is the two-arg atan2 equivalent
- `abs()` from TSL can return ambiguous types — construct manually with `abs(pos.x)` per component
- Refer to `.claude/skills/webgpu-threejs-tsl/` for TSL docs and reference
