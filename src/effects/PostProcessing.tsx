import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  EffectComposer,
  Bloom,
  ChromaticAberration,
  Noise,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, KernelSize } from 'postprocessing';
import * as THREE from 'three';
import type { Bands } from '../audio/bands';

interface PostProcessingProps {
  bandsRef: React.RefObject<Bands>;
}

/** Chromatic aberration that pulses on bass hits */
function ReactiveChroma({ bandsRef }: PostProcessingProps) {
  const offsetRef = useRef(new THREE.Vector2(0.0005, 0.0005));

  useFrame(() => {
    const sub = bandsRef.current.sub;
    const offset = 0.0005 + sub * 0.002;
    offsetRef.current.set(offset, offset * 0.6);
  });

  return (
    <ChromaticAberration
      offset={offsetRef.current}
      radialModulation
      modulationOffset={0.3}
    />
  );
}

export function PostProcessing({ bandsRef }: PostProcessingProps) {
  return (
    <EffectComposer multisampling={0}>
      {/* Selective bloom — only hits bright highlights, not everything */}
      <Bloom
        intensity={0.8}
        luminanceThreshold={0.4}
        luminanceSmoothing={0.6}
        kernelSize={KernelSize.LARGE}
        mipmapBlur
      />

      {/* Wide soft glow — very subtle, low intensity */}
      <Bloom
        intensity={0.3}
        luminanceThreshold={0.6}
        luminanceSmoothing={0.9}
        kernelSize={KernelSize.HUGE}
        mipmapBlur
      />

      {/* Chromatic aberration on bass */}
      <ReactiveChroma bandsRef={bandsRef} />

      {/* Subtle film grain — breaks banding on projectors */}
      <Noise
        blendFunction={BlendFunction.SOFT_LIGHT}
        opacity={0.08}
      />

      {/* Light vignette (shader already does its own) */}
      <Vignette
        offset={0.2}
        darkness={0.4}
        blendFunction={BlendFunction.NORMAL}
      />
    </EffectComposer>
  );
}
