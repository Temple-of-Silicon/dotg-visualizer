import * as THREE from "three/webgpu";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  atan,
  cross,
  dot,
  float,
  normalLocal,
  transformNormalToView,
  luminance,
  positionLocal,
  screenSize,
  screenUV,
  texture,
  time,
  uv,
  Fn,
  pass,
  select,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  length,
  mix,
  smoothstep,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import type { Bands } from "../audio/bands";

export class TerrainScene {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  clock: THREE.Clock;

  // Audio-reactive uniforms
  private uSub = uniform(0);
  private uBass = uniform(0);
  private uMid = uniform(0);
  private uHigh = uniform(0);
  private uPresence = uniform(0);
  private uEnergy = uniform(0);

  // Pattern uniforms (exposed for DialKit)
  private offset = uniform(vec2(0, 0));
  strength = uniform(10);
  waveScale = uniform(9.5);
  waveSpeed = uniform(-2.95);
  angleMod = uniform(90);

  // Cosine palette uniforms: color(t) = a + b * cos(2π(c·t + d))
  palA = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
  palB = uniform(new THREE.Vector3(0.43, 0.26, 0.82));
  palC = uniform(new THREE.Vector3(0, 0.3, 0.6));
  palD = uniform(new THREE.Vector3(0, 0.31, 0.69));
  phaseSpeedR = uniform(0.0);
  phaseSpeedG = uniform(-0.125);
  phaseSpeedB = uniform(0.125);

  // Camera params
  cameraHeight = 15;
  scrollSpeedX = 0.15;
  scrollSpeedY = 0.08;

  // Material params
  metalness = 0.2;
  roughness = 0.5;
  private terrainMaterial: THREE.MeshStandardNodeMaterial | null = null;
  private terrainMesh: THREE.Mesh | null = null;

  // Geometry type: 0=plane, 1=sphere, 2=tunnel
  private _geometryType = 0;
  private uGeometryType = uniform(0);

  // In-scene lyrics
  private lyricsCanvas: HTMLCanvasElement;
  private lyricsCtx: CanvasRenderingContext2D;
  private lyricsTexture: THREE.CanvasTexture;
  private lyricsMesh: THREE.Mesh;
  private lyricsOpacity = { current: 0, target: 0 };
  private lyricsOpacityU = uniform(0);

  // Bloom params (exposed for DialKit)
  bloomStrength = uniform(0.4);
  bloomThreshold = uniform(0.1);
  bloomRadius = uniform(0.85);

  // CRT params (exposed for DialKit)
  crtIntensity = uniform(0.5); // 0 = off, 1 = full CRT
  crtMaskSize = uniform(4.0); // phosphor cell size in pixels
  crtScanlines = uniform(0.15); // scanline darkness
  crtCurvature = uniform(0.04); // barrel distortion amount
  crtVignette = uniform(0.4); // edge darkening exponent

  private postProcessing: THREE.PostProcessing | null = null;
  private orbitControls: OrbitControls | null = null;
  private orbitEnabled = false;

  constructor(container: HTMLElement) {
    this.clock = new THREE.Clock();

    // Camera — top-down, chladni plate view
    this.camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.1,
      100,
    );
    this.camera.position.set(0, 15, 0);
    this.camera.lookAt(0, 0, 0);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#1a1a2e");

    // Lighting
    const directionalLight = new THREE.DirectionalLight("#ffffff", 2);
    directionalLight.position.set(0, 12, 0);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.set(1024, 1024);
    directionalLight.shadow.camera.near = 0.1;
    directionalLight.shadow.camera.far = 30;
    directionalLight.shadow.camera.top = 8;
    directionalLight.shadow.camera.right = 8;
    directionalLight.shadow.camera.bottom = -8;
    directionalLight.shadow.camera.left = -8;
    directionalLight.shadow.normalBias = 0.05;
    this.scene.add(directionalLight);

    const ambientLight = new THREE.AmbientLight("#fff", 1);
    this.scene.add(ambientLight);

    // Lyrics canvas — rendered as a textured plane in the scene
    this.lyricsCanvas = document.createElement("canvas");
    this.lyricsCanvas.width = 1024;
    this.lyricsCanvas.height = 1024;
    this.lyricsCtx = this.lyricsCanvas.getContext("2d")!;
    this.lyricsTexture = new THREE.CanvasTexture(this.lyricsCanvas);
    this.lyricsTexture.minFilter = THREE.LinearFilter;

    // Flame text shader — uses lyrics canvas as shape mask
    const lyricsTex = texture(this.lyricsTexture);
    const lyricsMat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });

    // Simple hash-based noise for flames
    const hash21 = Fn(([p]: [any]) => {
      const d = dot(p, vec2(127.1, 311.7));
      return d.sin().mul(43758.5453).fract();
    });

    const valueNoise = Fn(([p]: [any]) => {
      const i = vec2(p.x.floor(), p.y.floor());
      const f = vec2(p.x.fract(), p.y.fract());
      const u = f.mul(f).mul(float(3).sub(f.mul(2)));
      const a = hash21(i);
      const b = hash21(i.add(vec2(1, 0)));
      const c = hash21(i.add(vec2(0, 1)));
      const d = hash21(i.add(vec2(1, 1)));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    });

    // Flame shader — the text itself is the fuel; noise erodes it from the top
    // creating a burning/flickering effect. No offset texture samples = no ghosts.
    const flameShader = Fn(() => {
      const mainUv = uv().toVar();
      const textMask = lyricsTex.sample(mainUv).a;

      // Two octaves of noise scrolling upward
      const noise = valueNoise(
        vec2(mainUv.x.mul(6), mainUv.y.mul(5).sub(time.mul(2.5))),
      );
      const noise2 = valueNoise(
        vec2(mainUv.x.mul(12).add(3.7), mainUv.y.mul(10).sub(time.mul(4))),
      );
      const flicker = noise.mul(0.6).add(noise2.mul(0.4));

      // Noise modulates intensity across the text — creates fire color variation
      // Bottom of text stays bright (core), top gets eaten by noise (tips)
      const vertFade = smoothstep(float(0.25), float(0.7), mainUv.y);
      const intensity = textMask.mul(
        float(1).sub(flicker.mul(vertFade).mul(0.85)),
      ).max(0);

      // Fire gradient: DotG purple → magenta → orange → white
      const c1 = vec3(0.05, 0, 0.15);
      const c2 = vec3(0.4, 0.1, 0.6);
      const c3 = vec3(0.9, 0.2, 0.6);
      const c4 = vec3(1, 0.75, 0.5);
      const c5 = vec3(1, 0.95, 0.9);

      const t1 = smoothstep(float(0), float(0.15), intensity);
      const t2 = smoothstep(float(0.15), float(0.35), intensity);
      const t3 = smoothstep(float(0.35), float(0.55), intensity);
      const t4 = smoothstep(float(0.55), float(0.8), intensity);
      const fireColor = mix(
        mix(mix(mix(c1, c2, t1), c3, t2), c4, t3),
        c5,
        t4,
      );

      // Alpha from intensity — soft edges
      const alpha = smoothstep(float(0), float(0.06), intensity);

      return vec4(fireColor, alpha);
    });

    const flameResult = flameShader();
    lyricsMat.colorNode = vec3(flameResult.x, flameResult.y, flameResult.z);
    lyricsMat.opacityNode = flameResult.w.mul(this.lyricsOpacityU);

    // Vertex warp — candle-like wavering
    lyricsMat.positionNode = Fn(() => {
      const pos = positionLocal.toVar();
      const u = uv();
      // Slow, organic sway — stronger toward the top (flames waver more at tips)
      const heightFactor = smoothstep(float(0.3), float(0.9), u.y);
      const sway = valueNoise(
        vec2(u.x.mul(2).add(time.mul(0.3)), time.mul(0.7)),
      ).sub(0.5).mul(heightFactor).mul(0.3);
      const sway2 = valueNoise(
        vec2(u.y.mul(3).add(time.mul(0.5)), time.mul(1.1)),
      ).sub(0.5).mul(heightFactor).mul(0.15);
      pos.x.addAssign(sway);
      pos.y.addAssign(sway2);
      return pos;
    })();

    const lyricsGeo = new THREE.PlaneGeometry(6, 6, 32, 32);
    this.lyricsMesh = new THREE.Mesh(lyricsGeo, lyricsMat);
    this.scene.add(this.lyricsMesh);

    // Build terrain
    this.buildTerrain();

    // Renderer
    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    // Post-processing: bloom with firefly suppression
    this.postProcessing = new THREE.PostProcessing(this.renderer);
    const scenePass = pass(this.scene, this.camera);
    const sceneColor = scenePass.getTextureNode("output");

    // Soft-clamp brightness before bloom to kill specular fireflies.
    // Any pixel brighter than 1.0 luminance gets scaled down smoothly.
    const clampedInput = Fn(() => {
      const c = sceneColor.toVar();
      const lum = luminance(c.rgb);
      const scale = float(1).div(lum.max(1));
      c.assign(vec4(c.rgb.mul(scale), c.a));
      return c;
    })();

    // CRT effect — scanlines, RGB phosphor mask, vignette (applied BEFORE bloom)
    const crtEffect = Fn(() => {
      const color = sceneColor.toVar();
      const uv = screenUV;
      const pixel = uv.mul(screenSize);

      // --- Scanlines: darken every other horizontal line ---
      const scanline = pixel.y.mul(0.5).sin().mul(0.5).add(0.5); // 0–1
      const scanMask = float(1).sub(
        float(1).sub(scanline).mul(this.crtScanlines),
      );
      color.rgb.mulAssign(scanMask);

      // --- RGB phosphor mask ---
      // Each cell has 3 sub-pixels (R, G, B), staggered on alternating rows
      const cellX = pixel.x.div(this.crtMaskSize);
      const cellY = pixel.y.div(this.crtMaskSize);
      const rowOffset = cellX.floor().mul(0.5).fract(); // stagger
      const subX = cellX.mul(3).add(rowOffset).floor().mod(3); // 0, 1, or 2

      const maskR = select(subX.lessThan(0.5), float(3), float(0.5));
      const maskG = select(
        subX.greaterThanEqual(0.5).and(subX.lessThan(1.5)),
        float(3),
        float(0.5),
      );
      const maskB = select(subX.greaterThanEqual(1.5), float(3), float(0.5));
      const phosphorMask = vec3(maskR, maskG, maskB);

      // Soft cell borders
      const cellUV = vec2(
        cellX.mul(3).add(rowOffset).fract().mul(2).sub(1),
        cellY.fract().mul(2).sub(1),
      );
      const borderX = float(1).sub(cellUV.x.mul(cellUV.x).mul(0.3));
      const borderY = float(1).sub(cellUV.y.mul(cellUV.y).mul(0.3));
      const phosphor = phosphorMask.mul(borderX).mul(borderY);

      // Blend between original and phosphor-masked based on intensity
      color.rgb.assign(
        mix(color.rgb, color.rgb.mul(phosphor).div(1.5), this.crtIntensity),
      );

      // --- Vignette ---
      const centeredUV = uv.mul(2).sub(1); // -1 to 1
      const edgeX = float(1).sub(centeredUV.x.mul(centeredUV.x)).max(0);
      const edgeY = float(1).sub(centeredUV.y.mul(centeredUV.y)).max(0);
      const vignette = edgeX.mul(edgeY).pow(this.crtVignette);
      color.rgb.mulAssign(mix(float(1), vignette, this.crtIntensity));

      return color;
    })();

    // Bloom AFTER CRT — so phosphor glow bleeds naturally
    const bloomPass = bloom(clampedInput);
    bloomPass.threshold = this.bloomThreshold;
    bloomPass.strength = this.bloomStrength;
    bloomPass.radius = this.bloomRadius;
    bloomPass.smoothWidth.value = 0.3;

    this.postProcessing.outputNode = crtEffect.add(bloomPass);

    // Orbit controls (debug) — press 'o' to toggle
    this.orbitControls = new OrbitControls(
      this.camera,
      this.renderer.domElement,
    );
    this.orbitControls.enabled = false;
    this.orbitControls.enableDamping = true;
    window.addEventListener("keydown", (e) => {
      if (e.key === "o" || e.key === "O") {
        this.orbitEnabled = !this.orbitEnabled;
        this.orbitControls!.enabled = this.orbitEnabled;
        console.log(`OrbitControls: ${this.orbitEnabled ? "ON" : "OFF"}`);
      }
    });

    // Resize handler
    const onResize = () => {
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // Start render loop
    this.renderer.setAnimationLoop(() => this.animate());
  }

  private buildTerrain() {
    const material = new THREE.MeshStandardNodeMaterial({
      metalness: this.metalness,
      roughness: this.roughness,
      color: "#C478FF",
    });
    this.terrainMaterial = material;

    const normalLookUpShift = uniform(0.01);

    const vNormal = varying(vec3());
    const vD = varying(float(0));

    // Wave helper: (sin(v) + 1) * 0.5
    const wave = Fn(([v]: [any]) => {
      return v.sin().add(1).mul(0.5);
    });

    // Smooth abs — rounds the mirror crease so normals stay continuous
    const sabs = Fn(([x]: [any]) => {
      return x.mul(x).add(0.001).sqrt();
    });

    // Compute d — same value drives both height and color
    // Each geometry type maps surface coords differently:
    //   plane:  positionLocal.xz (flat)
    //   sphere: spherical coords (theta, phi) for uniform coverage
    //   tunnel: unwrapped cylinder (angle, y)
    const computeD = Fn(([position]: [any]) => {
      const isSphere = this.uGeometryType.greaterThanEqual(0.5).and(
        this.uGeometryType.lessThan(1.5),
      );
      const isTunnel = this.uGeometryType.greaterThanEqual(1.5);

      // Sphere: use spherical coords (theta, phi) scaled to ~radius
      const sphereTheta = atan(positionLocal.x, positionLocal.z); // azimuth
      const sphereR = length(vec3(positionLocal.x, positionLocal.y, positionLocal.z));
      const spherePhi = sphereR.max(0.001).reciprocal().mul(positionLocal.y).acos(); // polar
      const sphereX = sphereTheta.mul(2); // scale for pattern density
      const sphereY = spherePhi.mul(2);

      // Tunnel: unwrap cylinder
      const tunnelAngle = atan(positionLocal.x, positionLocal.z);
      const tunnelX = tunnelAngle.mul(4);
      const tunnelY = positionLocal.y;

      // Pick coordinates based on geometry type
      let px = select(isTunnel, tunnelX, position.x);
      px = select(isSphere, sphereX, px);
      let py = select(isTunnel, tunnelY, position.y);
      py = select(isSphere, sphereY, py);

      const mx = sabs(px).add(this.offset.x).add(0.75);
      const my = sabs(py).add(this.offset.y).add(0.75);
      const r = length(vec2(mx, my));
      const theta = atan(mx, my);
      const d = wave(r.mul(this.waveScale).add(time.mul(this.waveSpeed)));
      return d.add(theta.mul(theta).mul(theta).mul(0.25).mul(this.angleMod));
    });

    // Height from d — strength is already audio-modulated from App.tsx
    const terrainElevation = Fn(([position]: [any]) => {
      const d = computeD(position);
      return wave(d).mul(this.strength).mul(0.1);
    });

    // Position node — displace along surface normal by elevation
    material.positionNode = Fn(() => {
      const n = normalLocal.normalize();
      const eps = normalLookUpShift;

      // Tangent-space neighbours for finite-difference normals
      // Use two perpendicular tangent directions on the surface
      const tangentU = vec3(n.y, n.z.negate(), n.x).normalize().toVar();
      const tangentV = cross(n, tangentU).normalize().toVar();

      const neighbourA = positionLocal.xyz.add(tangentU.mul(eps)).toVar();
      const neighbourB = positionLocal.xyz.add(tangentV.mul(eps)).toVar();

      const position = positionLocal.xyz.toVar();
      const elevation = terrainElevation(positionLocal.xz);
      position.addAssign(n.mul(elevation));

      neighbourA.addAssign(
        normalLocal.normalize().mul(terrainElevation(neighbourA.xz)),
      );
      neighbourB.addAssign(
        normalLocal.normalize().mul(terrainElevation(neighbourB.xz)),
      );

      const toA = neighbourA.sub(position).normalize();
      const toB = neighbourB.sub(position).normalize();
      vNormal.assign(cross(toA, toB));

      // Pass d to fragment for coloring
      vD.assign(computeD(positionLocal.xz));

      return position;
    })();

    material.normalNode = transformNormalToView(vNormal);

    // Cosine palette: color(t) = a + b * cos(2π(c·t + d))
    const cosinePalette = Fn(([t]: [any]) => {
      const phaseAnimated = vec3(
        this.palD.x.add(time.mul(this.phaseSpeedR)),
        this.palD.y.add(time.mul(this.phaseSpeedG)),
        this.palD.z.add(time.mul(this.phaseSpeedB)),
      );
      const phase = this.palC
        .mul(t)
        .add(phaseAnimated)
        .mul(Math.PI * 2);
      const cosVec = vec3(phase.x.cos(), phase.y.cos(), phase.z.cos());
      return this.palA.add(this.palB.mul(cosVec));
    });

    // Palette color — shared between colorNode and emissiveNode
    const paletteColor = Fn(() => {
      const finalColor = cosinePalette(vD).toVar();

      // Very gentle slope shading
      const slope = dot(vNormal, vec3(0, 1, 0));
      const slopeDarken = smoothstep(float(0.0), float(0.3), slope);
      finalColor.mulAssign(mix(float(0.85), float(1.0), slopeDarken));

      // Energy glow on peaks
      const glowMix = smoothstep(float(0.6), float(1.0), vD).mul(this.uEnergy);
      finalColor.assign(mix(finalColor, cosinePalette(float(1)), glowMix));

      return finalColor;
    });

    material.colorNode = paletteColor();

    // Emissive — blends in based on geometry type (tunnel needs full self-illumination)
    // Plane/sphere get partial emissive for vibrancy, tunnel gets full
    const emissiveStrength = select(
      this.uGeometryType.greaterThanEqual(1.5),
      float(0.8), // tunnel: mostly emissive
      float(0.15), // plane/sphere: subtle glow
    );
    material.emissiveNode = paletteColor().mul(emissiveStrength);

    // Build initial geometry
    this.terrainMesh = new THREE.Mesh(
      this.createGeometry(this._geometryType),
      material,
    );
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = true;
    this.scene.add(this.terrainMesh);
  }

  private createGeometry(type: number): THREE.BufferGeometry {
    let geometry: THREE.BufferGeometry;

    switch (type) {
      case 1: {
        // Sphere — chladni patterns on a globe
        geometry = new THREE.SphereGeometry(4, 256, 256);
        break;
      }
      case 2: {
        // Tunnel — inverted cylinder, camera inside
        geometry = new THREE.CylinderGeometry(4, 4, 100, 256, 256, true);
        geometry.scale(-1, 1, 1); // flip normals inward
        break;
      }
      default: {
        // Plane — classic chladni plate
        geometry = new THREE.PlaneGeometry(16, 9, 512, 288);
        geometry.rotateX(-Math.PI * 0.5);
        break;
      }
    }

    geometry.deleteAttribute("uv");
    return geometry;
  }

  set geometryType(type: number) {
    const t = Math.round(type);
    if (t === this._geometryType || !this.terrainMesh) return;
    this._geometryType = t;
    this.uGeometryType.value = t;
    this.terrainMesh.geometry.dispose();
    this.terrainMesh.geometry = this.createGeometry(t);
  }

  get geometryType(): number {
    return this._geometryType;
  }

  /** Update the in-scene lyric text — drawn along a tight inward spiral */
  setLyric(text: string, visible: boolean) {
    this.lyricsOpacity.target = visible ? 1 : 0;

    const ctx = this.lyricsCtx;
    const w = this.lyricsCanvas.width;
    const h = this.lyricsCanvas.height;

    ctx.clearRect(0, 0, w, h);
    if (!text) return;

    const cx = w / 2;
    const cy = h / 2;

    // Spiral params — Archimedean: r = startR + growth * θ
    const startR = 16; // tight center
    const growth = 7; // px per radian — tight wraps
    const maxR = Math.min(w, h) / 2 - 20; // stay inside canvas
    const startAngle = 0;

    const chars = [...text];

    // Walk the spiral, placing chars with shrinking font toward center
    let theta = startAngle;
    for (let i = 0; i < chars.length; i++) {
      const r = startR + growth * (theta - startAngle);
      if (r > maxR) break; // stop when we'd go off canvas

      // Font size scales with radius — small at center, larger outward
      const fontSize = Math.max(12, Math.min(36, r * 0.18));
      ctx.font = `300 ${fontSize}px 'Fraunces', serif`;
      ctx.fillStyle = "#e0d8f0";
      ctx.textBaseline = "middle";

      const charW = ctx.measureText(chars[i]!).width;
      const spacing = charW + fontSize * 0.08; // slight extra breathing room

      // Advance by half char
      const dTheta = spacing / Math.max(r, 1);
      theta += dTheta / 2;

      const rMid = startR + growth * (theta - startAngle);
      const x = cx + rMid * Math.cos(theta);
      const y = cy + rMid * Math.sin(theta);

      // Tangent angle
      const tangent = theta + Math.PI / 2;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tangent);
      ctx.textAlign = "center";
      ctx.fillText(chars[i]!, 0, 0);
      ctx.restore();

      theta += dTheta / 2;
    }

    this.lyricsTexture.needsUpdate = true;
  }

  /** Call each frame with current audio bands */
  updateBands(bands: Bands) {
    this.uSub.value = bands.sub;
    this.uBass.value = bands.bass;
    this.uMid.value = bands.mid;
    this.uHigh.value = bands.high;
    this.uPresence.value = bands.presence;
    this.uEnergy.value = bands.energy;
  }

  private animate() {
    const t = this.clock.getElapsedTime();

    // Slowly scroll the terrain
    this.offset.value.x = t * this.scrollSpeedX;
    this.offset.value.y = t * this.scrollSpeedY;

    // Camera positioning per geometry type (skip when orbit controls active)
    if (!this.orbitEnabled) {
      if (this._geometryType === 2) {
        this.camera.fov = 70;
        this.camera.position.set(0, 0, 0.001);
        this.camera.lookAt(0, -10, 0);
        this.camera.updateProjectionMatrix();
      } else {
        this.camera.fov = 50;
        this.camera.position.set(0, this.cameraHeight, 0.001);
        this.camera.lookAt(0, 0, 0);
        this.camera.updateProjectionMatrix();
      }
    }
    if (this.orbitControls?.enabled) {
      this.orbitControls.update();
    }

    // Update material params
    if (this.terrainMaterial) {
      this.terrainMaterial.metalness = this.metalness;
      this.terrainMaterial.roughness = this.roughness;
    }

    // Lyrics — smooth opacity fade, position facing camera
    const lo = this.lyricsOpacity;
    lo.current += (lo.target - lo.current) * 0.08;
    this.lyricsMesh.visible = lo.current > 0.01;
    this.lyricsOpacityU.value = lo.current;

    if (this._geometryType === 2) {
      // Tunnel — lyrics inside, smaller than tunnel radius (~4),
      // close to camera, rendered on top
      this.lyricsMesh.position.set(0, -2, 0);
      this.lyricsMesh.rotation.set(Math.PI / 2, 0, 0);
      this.lyricsMesh.scale.setScalar(0.4);
      this.lyricsMesh.renderOrder = 10;
    } else {
      // Plane/Sphere — lyrics hover just above, facing camera
      this.lyricsMesh.position.set(0, this.cameraHeight * 0.6, 0);
      this.lyricsMesh.rotation.set(-Math.PI / 2, 0, 0);
      this.lyricsMesh.scale.setScalar(1);
      this.lyricsMesh.renderOrder = 0;
    }

    this.postProcessing!.render();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
