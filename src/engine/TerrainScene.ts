import * as THREE from "three/webgpu";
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

  // In-scene lyrics
  private lyricsCanvas: HTMLCanvasElement;
  private lyricsCtx: CanvasRenderingContext2D;
  private lyricsTexture: THREE.CanvasTexture;
  private lyricsMesh: THREE.Mesh;
  private lyricsOpacity = { current: 0, target: 0 };
  private lyricsMaterial: THREE.MeshBasicNodeMaterial | null = null;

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

    const ambientLight = new THREE.AmbientLight("#fff", 0.5);
    this.scene.add(ambientLight);

    // Lyrics canvas — rendered as a textured plane in the scene
    this.lyricsCanvas = document.createElement("canvas");
    this.lyricsCanvas.width = 1024;
    this.lyricsCanvas.height = 256;
    this.lyricsCtx = this.lyricsCanvas.getContext("2d")!;
    this.lyricsTexture = new THREE.CanvasTexture(this.lyricsCanvas);
    this.lyricsTexture.minFilter = THREE.LinearFilter;

    // Flame text shader — uses lyrics canvas as shape mask
    const lyricsTex = texture(this.lyricsTexture);
    const lyricsMat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Simple hash-based noise for flames (no external noise imports needed)
    const hash21 = Fn(([p]: [any]) => {
      const d = dot(p, vec2(127.1, 311.7));
      return d.sin().mul(43758.5453).fract();
    });

    const valueNoise = Fn(([p]: [any]) => {
      const i = vec2(p.x.floor(), p.y.floor());
      const f = vec2(p.x.fract(), p.y.fract());
      // Smooth interpolation
      const u = f.mul(f).mul(float(3).sub(f.mul(2)));
      const a = hash21(i);
      const b = hash21(i.add(vec2(1, 0)));
      const c = hash21(i.add(vec2(0, 1)));
      const d = hash21(i.add(vec2(1, 1)));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    });

    lyricsMat.colorNode = Fn(() => {
      const mainUv = uv().toVar();

      // Sample the text mask — white text on transparent
      const textMask = lyricsTex.sample(mainUv).a;

      // Expand the mask upward for flame rise area
      const flameUv = vec2(mainUv.x, mainUv.y.add(0.15));
      const textBelow = lyricsTex.sample(flameUv).a;
      const fuelMask = textMask.max(textBelow.mul(0.6));

      // Value noise displaced by time — flames rise upward
      const noise = valueNoise(
        vec2(mainUv.x.mul(4), mainUv.y.mul(3).sub(time.mul(1.5))),
      );
      const noise2 = valueNoise(
        vec2(mainUv.x.mul(8).add(0.5), mainUv.y.mul(6).sub(time.mul(2.5))),
      );
      const combinedNoise = noise.mul(0.7).add(noise2.mul(0.3));

      // Shape: text mask eroded by noise, stronger at top (flames taper)
      const taper = smoothstep(float(0.1), float(0.7), mainUv.y);
      const flameShape = fuelMask.sub(combinedNoise.mul(taper).mul(0.8)).max(0);

      // Fire gradient: dark core → purple → magenta → orange → white
      const c1 = vec3(0.035, 0, 0.2); // deep purple core
      const c2 = vec3(0.37, 0.12, 0.58); // purple
      const c3 = vec3(0.88, 0.18, 0.59); // magenta
      const c4 = vec3(1, 0.74, 0.5); // orange
      const c5 = vec3(1, 0.94, 0.86); // near-white tips

      const t1 = smoothstep(float(0), float(0.2), flameShape);
      const t2 = smoothstep(float(0.2), float(0.4), flameShape);
      const t3 = smoothstep(float(0.4), float(0.6), flameShape);
      const t4 = smoothstep(float(0.6), float(0.85), flameShape);
      const fireColor = mix(
        mix(mix(mix(c1, c2, t1), c3, t2), c4, t3),
        c5,
        t4,
      );

      // Alpha: flame shape with smooth edges
      const alpha = smoothstep(float(0), float(0.05), flameShape);

      return vec4(fireColor, alpha);
    })();

    this.lyricsMaterial = lyricsMat;

    const lyricsGeo = new THREE.PlaneGeometry(8, 2);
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
    const computeD = Fn(([position]: [any]) => {
      const mx = sabs(position.x).add(this.offset.x).add(0.75);
      const my = sabs(position.y).add(this.offset.y).add(0.75);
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

    // Color node — cosine palette driven by d
    material.colorNode = Fn(() => {
      const finalColor = cosinePalette(vD).toVar();

      // Very gentle slope shading
      const slope = dot(vNormal, vec3(0, 1, 0));
      const slopeDarken = smoothstep(float(0.0), float(0.3), slope);
      finalColor.mulAssign(mix(float(0.85), float(1.0), slopeDarken));

      // Energy glow on peaks
      const glowMix = smoothstep(float(0.6), float(1.0), vD).mul(this.uEnergy);
      finalColor.assign(mix(finalColor, cosinePalette(float(1)), glowMix));

      return finalColor;
    })();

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
        geometry = new THREE.CylinderGeometry(4, 4, 20, 256, 256, true);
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
    this.terrainMesh.geometry.dispose();
    this.terrainMesh.geometry = this.createGeometry(t);
  }

  get geometryType(): number {
    return this._geometryType;
  }

  /** Update the in-scene lyric text */
  setLyric(text: string, visible: boolean) {
    this.lyricsOpacity.target = visible ? 1 : 0;

    const ctx = this.lyricsCtx;
    const w = this.lyricsCanvas.width;
    const h = this.lyricsCanvas.height;

    ctx.clearRect(0, 0, w, h);
    if (!text) return;

    ctx.font = "300 64px 'Fraunces', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e0d8f0";
    ctx.fillText(text, w / 2, h / 2, w - 40);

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

    // Camera positioning per geometry type
    if (this._geometryType === 2) {
      // Tunnel — inside, looking down the axis
      this.camera.position.set(0, 0, 0.001);
      this.camera.lookAt(0, -10, 0);
    } else {
      // Plane & Sphere — top-down
      this.camera.position.set(0, this.cameraHeight, 0.001);
      this.camera.lookAt(0, 0, 0);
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
    if (this.lyricsMaterial) {
      this.lyricsMaterial.opacity = lo.current;
    }

    if (this._geometryType === 2) {
      // Tunnel — lyrics float in center, facing down the axis
      this.lyricsMesh.position.set(0, -5, 0);
      this.lyricsMesh.rotation.set(-Math.PI / 2, 0, 0);
    } else {
      // Plane/Sphere — lyrics hover just above, facing camera
      this.lyricsMesh.position.set(0, this.cameraHeight * 0.6, 0);
      this.lyricsMesh.rotation.set(-Math.PI / 2, 0, 0);
    }

    this.postProcessing!.render();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
