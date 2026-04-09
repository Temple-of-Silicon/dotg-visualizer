import * as THREE from 'three/webgpu';
import {
  mx_noise_float,
  cross,
  dot,
  float,
  transformNormalToView,
  positionLocal,
  sign,
  Fn,
  uniform,
  varying,
  vec2,
  vec3,
  Loop,
  abs,
  mix,
  smoothstep,
} from 'three/tsl';
import type { Bands } from '../audio/bands';
import type { CosinePalette } from '../scenes/types';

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

  // Terrain uniforms (exposed for DialKit)
  private offset = uniform(vec2(0, 0));
  strength = uniform(10);
  positionFrequency = uniform(0.175);
  warpFrequency = uniform(6);
  warpStrength = uniform(1);
  noiseIterations = uniform(3);

  // Camera params
  cameraHeight = 10;
  cameraDistance = 8;
  orbitSpeed = 0.05;
  scrollSpeedX = 0.15;
  scrollSpeedY = 0.08;

  // Material params
  metalness = 0.2;
  roughness = 0.5;
  private terrainMaterial: THREE.MeshStandardNodeMaterial | null = null;
  waterMaterial: THREE.MeshPhysicalMaterial | null = null;

  // Cosine palette uniforms: color(t) = a + b * cos(2π(c·t + d))
  private palA = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
  private palB = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
  private palC = uniform(new THREE.Vector3(1.0, 0.7, 0.4));
  private palD = uniform(new THREE.Vector3(0.80, 0.90, 0.30));

  constructor(container: HTMLElement) {
    this.clock = new THREE.Clock();

    // Camera — top-down, chladni plate view
    this.camera = new THREE.PerspectiveCamera(
      35,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    this.camera.position.set(0, 15, 0);
    this.camera.lookAt(0, 0, 0);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a1a2e');

    // Lighting
    const directionalLight = new THREE.DirectionalLight('#ffffff', 2);
    directionalLight.position.set(6.25, 3, 4);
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

    const ambientLight = new THREE.AmbientLight('#2a2a4e', 0.8);
    this.scene.add(ambientLight);

    // Build terrain
    this.buildTerrain();

    // Renderer
    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    // Resize handler
    const onResize = () => {
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    // Start render loop
    this.renderer.setAnimationLoop(() => this.animate());
  }

  private buildTerrain() {
    const material = new THREE.MeshStandardNodeMaterial({
      metalness: this.metalness,
      roughness: this.roughness,
      color: '#C478FF',
    });
    this.terrainMaterial = material;

    const normalLookUpShift = uniform(0.01);

    const vNormal = varying(vec3());
    const vPosition = varying(vec3());

    // Terrain elevation function — uses abs() for 4-way mirror
    const terrainElevation = Fn(([position]: [any]) => {
      // MIRROR: abs() creates 4-quadrant symmetry
      const mirroredPos = abs(position);

      const warpedPosition = mirroredPos.add(this.offset).toVar();
      warpedPosition.addAssign(
        mx_noise_float(
          warpedPosition.mul(this.positionFrequency).mul(this.warpFrequency),
          1,
          0
        ).mul(this.warpStrength)
      );

      const elevation = float(0).toVar();
      Loop(
        { type: 'float', start: float(1), end: this.noiseIterations.toFloat(), condition: '<=' },
        ({ i }: { i: any }) => {
          const noiseInput = warpedPosition
            .mul(this.positionFrequency)
            .mul(i.mul(2))
            .add(i.mul(987));
          const noise = mx_noise_float(noiseInput, 1, 0).div(i.add(1).mul(2));
          elevation.addAssign(noise);
        }
      );

      // Audio reactivity: bass/sub amplify the terrain
      const audioStrength = this.strength.add(this.uBass.mul(8)).add(this.uSub.mul(5));

      const elevationSign = sign(elevation);
      elevation.assign(
        elevation.abs().pow(2).mul(elevationSign).mul(audioStrength)
      );

      return elevation;
    });

    // Position node — displace Y by elevation
    material.positionNode = Fn(() => {
      const neighbourA = positionLocal.xyz.add(vec3(normalLookUpShift, 0.0, 0.0)).toVar();
      const neighbourB = positionLocal.xyz.add(vec3(0.0, 0.0, normalLookUpShift.negate())).toVar();

      const position = positionLocal.xyz.toVar();
      const elevation = terrainElevation(positionLocal.xz);
      position.y.addAssign(elevation);

      neighbourA.y.addAssign(terrainElevation(neighbourA.xz));
      neighbourB.y.addAssign(terrainElevation(neighbourB.xz));

      const toA = neighbourA.sub(position).normalize();
      const toB = neighbourB.sub(position).normalize();
      vNormal.assign(cross(toA, toB));
      vPosition.assign(position);

      return position;
    })();

    material.normalNode = transformNormalToView(vNormal);

    // Cosine palette: color(t) = a + b * cos(2π(c·t + d))
    const cosinePalette = Fn(([t]: [any]) => {
      const phase = this.palC.mul(t).add(this.palD).mul(Math.PI * 2);
      const cosVec = vec3(
        phase.x.cos(),
        phase.y.cos(),
        phase.z.cos()
      );
      return this.palA.add(this.palB.mul(cosVec));
    });

    // Color node — cosine palette driven by elevation
    material.colorNode = Fn(() => {
      // Normalize height: map absolute elevation to 0-1
      const t = smoothstep(float(0.0), float(5.0), vPosition.y.abs());
      const finalColor = cosinePalette(t).toVar();

      // Subtle slope shading (not too aggressive from top-down view)
      const slope = dot(vNormal, vec3(0, 1, 0));
      const slopeDarken = smoothstep(float(0.0), float(0.5), slope);
      finalColor.mulAssign(mix(float(0.6), float(1.0), slopeDarken));

      // Energy glow: push peaks toward t=1 color
      const glowMix = smoothstep(float(2.0), float(5.0), vPosition.y.abs()).mul(this.uEnergy);
      finalColor.assign(mix(finalColor, cosinePalette(float(1)), glowMix));

      return finalColor;
    })();

    // Geometry — high-res plane
    const geometry = new THREE.PlaneGeometry(10, 10, 500, 500);
    geometry.deleteAttribute('uv');
    geometry.deleteAttribute('normal');
    geometry.rotateX(-Math.PI * 0.5);

    const terrain = new THREE.Mesh(geometry, material);
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    this.scene.add(terrain);

    // Dark reflective water plane at y=0
    const waterMat = new THREE.MeshPhysicalMaterial({
      transmission: 0.8,
      roughness: 0.3,
      ior: 1.333,
      color: '#1a1a2e',
      thickness: 0.5,
    });
    this.waterMaterial = waterMat;
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10, 1, 1),
      waterMat
    );
    water.rotation.x = -Math.PI * 0.5;
    water.position.y = -0.1;
    this.scene.add(water);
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

  /** Update scene palette from scene registry */
  setPalette(palette: CosinePalette) {
    this.palA.value.set(...palette.a);
    this.palB.value.set(...palette.b);
    this.palC.value.set(...palette.c);
    this.palD.value.set(...palette.d);
  }

  private animate() {
    const t = this.clock.getElapsedTime();

    // Slowly scroll the terrain — creates infinite movement
    this.offset.value.x = t * this.scrollSpeedX;
    this.offset.value.y = t * this.scrollSpeedY;

    // Top-down chladni plate view — fixed, no orbit
    this.camera.position.set(0, this.cameraHeight, 0.001); // tiny z offset to avoid gimbal lock
    this.camera.lookAt(0, 0, 0);

    // Update material params that DialKit might have changed
    if (this.terrainMaterial) {
      this.terrainMaterial.metalness = this.metalness;
      this.terrainMaterial.roughness = this.roughness;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
