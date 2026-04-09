import * as THREE from "three/webgpu";
import {
  atan,
  cross,
  dot,
  float,
  transformNormalToView,
  luminance,
  positionLocal,
  time,
  Fn,
  pass,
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

    const bloomPass = bloom(clampedInput);
    bloomPass.threshold = this.bloomThreshold;
    bloomPass.strength = this.bloomStrength;
    bloomPass.radius = this.bloomRadius;
    bloomPass.smoothWidth.value = 0.3;

    this.postProcessing.outputNode = sceneColor.add(bloomPass);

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
    const geometry = new THREE.PlaneGeometry(10, 10, 500, 500);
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
