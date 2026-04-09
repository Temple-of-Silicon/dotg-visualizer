import * as THREE from "three/webgpu";
import {
  atan,
  cross,
  dot,
  float,
  transformNormalToView,
  luminance,
  positionLocal,
  screenSize,
  screenUV,
  time,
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

    // Height from d — sin wraps smoothly just like the cosine palette does
    const terrainElevation = Fn(([position]: [any]) => {
      const d = computeD(position);
      const audioStrength = this.strength
        .add(this.uBass.mul(8))
        .add(this.uSub.mul(5));
      return wave(d).mul(audioStrength).mul(0.1);
    });

    // Position node — displace Y by elevation
    material.positionNode = Fn(() => {
      const neighbourA = positionLocal.xyz
        .add(vec3(normalLookUpShift, 0.0, 0.0))
        .toVar();
      const neighbourB = positionLocal.xyz
        .add(vec3(0.0, 0.0, normalLookUpShift.negate()))
        .toVar();

      const position = positionLocal.xyz.toVar();
      const elevation = terrainElevation(positionLocal.xz);
      position.y.addAssign(elevation);

      neighbourA.y.addAssign(terrainElevation(neighbourA.xz));
      neighbourB.y.addAssign(terrainElevation(neighbourB.xz));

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

    // Geometry — high-res plane
    const geometry = new THREE.PlaneGeometry(16, 9, 512, 288);
    geometry.deleteAttribute("uv");
    geometry.deleteAttribute("normal");
    geometry.rotateX(-Math.PI * 0.5);

    const terrain = new THREE.Mesh(geometry, material);
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    this.scene.add(terrain);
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

    // Top-down chladni plate view
    this.camera.position.set(0, this.cameraHeight, 0.001);
    this.camera.lookAt(0, 0, 0);

    // Update material params
    if (this.terrainMaterial) {
      this.terrainMaterial.metalness = this.metalness;
      this.terrainMaterial.roughness = this.roughness;
    }

    this.postProcessing!.render();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
