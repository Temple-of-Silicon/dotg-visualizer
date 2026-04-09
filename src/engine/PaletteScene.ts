import * as THREE from 'three/webgpu';
import {
  atan,
  float,
  Fn,
  length,
  min,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  abs,
} from 'three/tsl';
import type { Bands } from '../audio/bands';

export class PaletteScene {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;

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
  waveScale = uniform(30);
  waveSpeed = uniform(-0.5);
  angleMod = uniform(90);
  patternScale = uniform(20);
  phaseSpeedR = uniform(0.0);
  phaseSpeedG = uniform(-0.125);
  phaseSpeedB = uniform(0.125);

  // Aspect ratio
  private aspect = uniform(1);

  constructor(container: HTMLElement) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new THREE.Scene();

    this.aspect.value = container.clientWidth / container.clientHeight;

    this.buildShader();

    this.renderer = new THREE.WebGPURenderer({ antialias: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    const onResize = () => {
      this.aspect.value = container.clientWidth / container.clientHeight;
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    this.renderer.setAnimationLoop(() => {
      this.renderer.render(this.scene, this.camera);
    });
  }

  private buildShader() {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });

    // Cosine palette function
    const palette = Fn(([t]: [any]) => {
      const phaseAnimated = vec3(
        this.phase.x.add(time.mul(this.phaseSpeedR)),
        this.phase.y.add(time.mul(this.phaseSpeedG)),
        this.phase.z.add(time.mul(this.phaseSpeedB)),
      );
      const ct = this.osc.mul(t).add(phaseAnimated).mul(Math.PI * 2);
      const cosVec = vec3(ct.x.cos(), ct.y.cos(), ct.z.cos());
      return this.brightness.add(this.contrast.mul(cosVec));
    });

    // Wave helper: (sin(v) + 1) * 0.5
    const wave = Fn(([v]: [any]) => {
      return v.sin().add(1).mul(0.5);
    });

    // 2D rotation
    const rot2 = Fn(([px, py, a]: [any, any, any]) => {
      const c = a.cos();
      const s = a.sin();
      return vec2(c.mul(px).sub(s.mul(py)), s.mul(px).add(c.mul(py)));
    });

    material.colorNode = Fn(() => {
      // Center UVs and correct for aspect ratio
      const rawUv = uv().sub(0.5);
      const centered = vec2(rawUv.x.mul(this.aspect), rawUv.y);

      // Rotate by PI (180°, same as negating)
      const rotated = rot2(centered.x, centered.y, float(Math.PI));

      // Mirror symmetry
      const mirrored = abs(rotated).toVar();
      mirrored.x.addAssign(0.75);
      mirrored.y.addAssign(0.75);

      // Polar coordinates
      const p2 = mirrored;
      const r = length(p2);
      const theta = atan(p2.x, p2.y);

      // Wave pattern
      const d = wave(r.mul(this.waveScale).add(time.mul(this.waveSpeed))).toVar();

      // Angle modulation
      d.addAssign(theta.mul(theta).mul(theta).mul(0.25).mul(this.angleMod));

      // Circle pattern (distance field)
      const pat = length(mirrored.sub(vec2(0, 0.2))).sub(0.2).toVar();
      const rotP = rot2(mirrored.x, mirrored.y, float(0.25));
      pat.assign(min(pat, length(rotP.sub(vec2(0, 0.4))).sub(0.2)));
      pat.assign(min(pat, length(mirrored).sub(0.2)));
      pat.assign(pat.mul(this.patternScale).cos());

      // Final color via cosine palette
      const col = palette(d);

      return col;
    })();

    const geometry = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geometry, material);
    this.scene.add(mesh);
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
