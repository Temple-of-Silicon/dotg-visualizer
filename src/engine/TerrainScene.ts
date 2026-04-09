import * as THREE from 'three/webgpu';
import {
  mx_noise_float,
  color,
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

  // Palette uniforms
  private colorA = uniform(color('#9a7aba'));
  private colorB = uniform(color('#2a1040'));
  private colorC = uniform(color('#d0c0e0'));

  constructor(container: HTMLElement) {
    this.clock = new THREE.Clock();

    // Camera — angled view looking at mirrored terrain
    this.camera = new THREE.PerspectiveCamera(
      35,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    this.camera.position.set(0, 12, 8);
    this.camera.lookAt(0, 0, 0);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0a0a);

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

    const ambientLight = new THREE.AmbientLight('#443355', 0.6);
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
      color: '#9a7aba',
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

    // Color node — palette-based coloring by elevation and slope
    material.colorNode = Fn(() => {
      const finalColor = this.colorB.toVar();

      // Low areas: color B (deep)
      // Mid areas: color A (main)
      const midMix = smoothstep(float(-0.5), float(0.5), vPosition.y);
      finalColor.assign(mix(this.colorB, this.colorA, midMix));

      // Peaks: color C (bright)
      const peakMix = smoothstep(float(1.0), float(2.5), vPosition.y);
      finalColor.assign(mix(finalColor, this.colorC, peakMix));

      // Steep slopes: darken
      const slope = dot(vNormal, vec3(0, 1, 0));
      const slopeDarken = smoothstep(float(0.3), float(0.7), slope);
      finalColor.assign(mix(this.colorB.mul(0.5), finalColor, slopeDarken));

      // Energy glow on peaks
      const glowMix = smoothstep(float(1.5), float(3.0), vPosition.y).mul(this.uEnergy);
      finalColor.assign(mix(finalColor, this.colorC, glowMix));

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
      color: '#1a0a2a',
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
  setPalette(palette: [string, string, string]) {
    this.colorA.value.set(palette[0]);
    this.colorB.value.set(palette[1]);
    this.colorC.value.set(palette[2]);
  }

  private animate() {
    const t = this.clock.getElapsedTime();

    // Slowly scroll the terrain — creates infinite movement
    this.offset.value.x = t * this.scrollSpeedX;
    this.offset.value.y = t * this.scrollSpeedY;

    // Gentle camera orbit
    this.camera.position.x = Math.sin(t * this.orbitSpeed) * this.cameraDistance * 0.3;
    this.camera.position.z = this.cameraDistance + Math.cos(t * this.orbitSpeed) * 3;
    this.camera.position.y = this.cameraHeight + Math.sin(t * 0.03) * 2;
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
