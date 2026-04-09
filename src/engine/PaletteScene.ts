import * as THREE from "three/webgpu";
import {
  atan,
  cross,
  float,
  Fn,
  length,
  positionLocal,
  time,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
  abs,
} from "three/tsl";
import type { Bands } from "../audio/bands";

export class PaletteScene {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;

  // Audio-reactive uniforms
  private uSub = uniform(0);
  private uBass = uniform(0);
  private uMid = uniform(0);
  private uHigh = uniform(0);
  private uPresence = uniform(0);
  private uEnergy = uniform(0);

  // Cosine palette uniforms
  contrast = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
  osc = uniform(new THREE.Vector3(1.0, 1.0, 1.0));
  phase = uniform(new THREE.Vector3(0.0, 0.33, 0.67));
  brightness = uniform(new THREE.Vector3(0.5, 0.5, 0.5));

  // Pattern uniforms
  waveScale = uniform(6);
  waveSpeed = uniform(-0.5);
  angleMod = uniform(50);
  patternScale = uniform(20);
  phaseSpeedR = uniform(0.0);
  phaseSpeedG = uniform(-0.125);
  phaseSpeedB = uniform(0.125);

  // Height displacement
  heightMultiplier = uniform(1.5);

  // Camera
  cameraHeight = 15;

  constructor(container: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(
      35,
      container.clientWidth / container.clientHeight,
      0.1,
      100,
    );
    this.camera.position.set(0, this.cameraHeight, 0.001);
    this.camera.lookAt(0, 0, 0);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#0a0a0a");

    // Lighting
    const dirLight = new THREE.DirectionalLight("#ffffff", 2);
    dirLight.position.set(6, 3, 4);
    dirLight.castShadow = true;
    this.scene.add(dirLight);

    const ambLight = new THREE.AmbientLight("#2a2a4e", 0.8);
    this.scene.add(ambLight);

    this.buildShader();

    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    const onResize = () => {
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    this.renderer.setAnimationLoop(() => this.animate());
  }

  private buildShader() {
    const material = new THREE.MeshStandardNodeMaterial({
      metalness: 0,
      roughness: 0,
      side: THREE.DoubleSide,
    });

    // Varyings to pass values from vertex → fragment
    const vD = varying(float(0)); // full d (for color)
    const vNormal = varying(vec3());

    // Wave helper: (sin(v) + 1) * 0.5
    const wave = Fn(([v]: [any]) => {
      return v.sin().add(1).mul(0.5);
    });

    // Compute the raw wave value from an XZ position (0-1, for height)
    const computeWave = Fn(([pos]: [any]) => {
      const mx = abs(pos.x).add(0.75);
      const my = abs(pos.y).add(0.75);
      const r = length(vec2(mx, my));
      return wave(r.mul(this.waveScale).add(time.mul(this.waveSpeed)));
    });

    // Compute full d (wave + angle mod) for color
    const computeD = Fn(([pos]: [any]) => {
      const mx = abs(pos.x).add(0.75);
      const my = abs(pos.y).add(0.75);
      const r = length(vec2(mx, my));
      const theta = atan(mx, my);

      const d = wave(
        r.mul(this.waveScale).add(time.mul(this.waveSpeed)),
      ).toVar();
      d.addAssign(theta.mul(theta).mul(theta).mul(0.25).mul(this.angleMod));
      return d;
    });

    // Cosine palette function
    const palette = Fn(([t]: [any]) => {
      const phaseAnimated = vec3(
        this.phase.x.add(time.mul(this.phaseSpeedR)),
        this.phase.y.add(time.mul(this.phaseSpeedG)),
        this.phase.z.add(time.mul(this.phaseSpeedB)),
      );
      const ct = this.osc
        .mul(t)
        .add(phaseAnimated)
        .mul(Math.PI * 2);
      const cosVec = vec3(ct.x.cos(), ct.y.cos(), ct.z.cos());
      return this.brightness.add(this.contrast.mul(cosVec));
    });

    // Position node — displace Y by d * heightMultiplier
    const normalLookUpShift = float(0.01);

    material.positionNode = Fn(() => {
      const position = positionLocal.xyz.toVar();

      // Wave for height (bounded 0-1)
      const w = computeWave(position.xz);
      const height = w.mul(this.heightMultiplier);
      position.y.addAssign(height);

      // Finite-difference normals using the same wave
      const neighbourA = positionLocal.xyz
        .add(vec3(normalLookUpShift, 0, 0))
        .toVar();
      const neighbourB = positionLocal.xyz
        .add(vec3(0, 0, normalLookUpShift.negate()))
        .toVar();
      neighbourA.y.addAssign(
        computeWave(neighbourA.xz).mul(this.heightMultiplier),
      );
      neighbourB.y.addAssign(
        computeWave(neighbourB.xz).mul(this.heightMultiplier),
      );

      const toA = neighbourA.sub(position).normalize();
      const toB = neighbourB.sub(position).normalize();
      vNormal.assign(cross(toA, toB));

      // Full d (with angle mod) for color
      vD.assign(computeD(position.xz));

      return position;
    })();

    material.normalNode = transformNormalToView(vNormal);

    // Color node — same d drives the palette
    material.colorNode = Fn(() => {
      return palette(vD);
    })();

    // High-res subdivided plane on XZ
    const geometry = new THREE.PlaneGeometry(10, 10, 500, 500);
    geometry.deleteAttribute("uv");
    geometry.deleteAttribute("normal");
    geometry.rotateX(-Math.PI * 0.5);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
  }

  private animate() {
    this.camera.position.set(0, this.cameraHeight, 0.001);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  updateBands(bands: Bands) {
    this.uSub.value = bands.sub;
    this.uBass.value = bands.bass;
    this.uMid.value = bands.mid;
    this.uHigh.value = bands.high;
    this.uPresence.value = bands.presence;
    this.uEnergy.value = bands.energy;
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
