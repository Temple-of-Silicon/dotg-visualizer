import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Bands } from '../audio/bands';
import bentovFrag from '../shaders/bentov-field.frag?raw';
import fullscreenVert from '../shaders/fullscreen.vert?raw';

interface BentovFieldProps {
  bandsRef: React.RefObject<Bands>;
  palette: [string, string, string];
}

function hexToVec3(hex: string): THREE.Color {
  return new THREE.Color(hex);
}

export function BentovField({ bandsRef, palette }: BentovFieldProps) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const { size } = useThree();

  const uniforms = useRef({
    u_time: { value: 0 },
    u_sub: { value: 0 },
    u_bass: { value: 0 },
    u_mid: { value: 0 },
    u_high: { value: 0 },
    u_presence: { value: 0 },
    u_energy: { value: 0 },
    u_color_a: { value: hexToVec3(palette[0]) },
    u_color_b: { value: hexToVec3(palette[1]) },
    u_color_c: { value: hexToVec3(palette[2]) },
    u_resolution: { value: new THREE.Vector2(size.width, size.height) },
  }).current;

  useFrame(({ clock }) => {
    const mat = materialRef.current;
    if (!mat) return;

    const bands = bandsRef.current;
    mat.uniforms.u_time!.value = clock.getElapsedTime();
    mat.uniforms.u_sub!.value = bands.sub;
    mat.uniforms.u_bass!.value = bands.bass;
    mat.uniforms.u_mid!.value = bands.mid;
    mat.uniforms.u_high!.value = bands.high;
    mat.uniforms.u_presence!.value = bands.presence;
    mat.uniforms.u_energy!.value = bands.energy;
    mat.uniforms.u_resolution!.value.set(size.width, size.height);
  });

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={fullscreenVert}
        fragmentShader={bentovFrag}
        uniforms={uniforms}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
}
