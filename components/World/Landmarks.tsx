'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  Color,
  Group,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Vector3,
} from 'three';

import { sunDirection } from './sky';
import { setUniform } from './utils';

import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   The sun: far beyond the stations, always in the same direction, with
   the ghosts its light leaves in the lens. (Planets are painted into the
   sky plates or are part of a station.)
   ------------------------------------------------------------------ */

const sunVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    gl_Position = projectionMatrix * mv;
  }
`;

const sunFragment = /* glsl */ `
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    float core = smoothstep(0.09, 0.0, r);
    float corona = exp(-r * 7.0) * 0.9 + exp(-r * 2.2) * 0.25;
    // Long thin rays, slowly shimmering
    float rays = pow(abs(cos(a * 4.0)), 60.0) * 0.6 + pow(abs(cos(a * 7.0 + 0.4)), 120.0) * 0.35;
    rays *= exp(-r * 2.6) * (0.85 + 0.15 * sin(uTime * 0.7 + a * 3.0));
    vec3 col = vec3(1.0, 0.94, 0.86) * (core * 6.0 + corona * 2.2 + rays * 2.4);
    float alpha = clamp(core + corona + rays, 0.0, 1.0);
    gl_FragColor = vec4(col * uIntensity, alpha * uIntensity);
  }
`;

const flareFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uRing;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float disc = smoothstep(1.0, 0.75, r) * (1.0 - uRing);
    float ring = smoothstep(0.08, 0.0, abs(r - 0.85)) * uRing;
    float alpha = (disc * 0.5 + ring) * uIntensity;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

const flares = [
  { at: 0.35, size: 0.06, color: '#ffd9a8', ring: 0 },
  { at: 0.7, size: 0.035, color: '#cfe4ff', ring: 0 },
  { at: 1.2, size: 0.12, color: '#ffc9a0', ring: 1 },
  { at: 1.55, size: 0.05, color: '#fde68a', ring: 0 },
  { at: 1.9, size: 0.18, color: '#b9d0ff', ring: 1 },
];

const sunPosition = new Vector3();
const projected = new Vector3();
const ghost = new Vector3();

function buildMaterials(theme: WorldTheme) {
  const light = theme === 'light' ? 1 : 0;
  return {
    sun: new ShaderMaterial({
      uniforms: { uIntensity: { value: light ? 0.55 : 1 }, uTime: { value: 0 } },
      vertexShader: sunVertex,
      fragmentShader: sunFragment,
      transparent: true,
      depthWrite: false,
      blending: light ? NormalBlending : AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
    flares: flares.map(
      (flare) =>
        new ShaderMaterial({
          uniforms: {
            uColor: { value: new Color(flare.color) },
            uIntensity: { value: 0 },
            uRing: { value: flare.ring },
          },
          vertexShader: sunVertex,
          fragmentShader: flareFragment,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: AdditiveBlending,
          toneMapped: false,
          fog: false,
        })
    ),
  };
}

/** The sun and its lens flare */
export function Landmarks({ theme }: { theme: WorldTheme }) {
  const sunRef = useRef<Mesh>(null);
  const flaresRef = useRef<Group>(null);
  const materials = useMemo(() => buildMaterials(theme), [theme]);

  useEffect(
    () => () => {
      materials.sun.dispose();
      materials.flares.forEach((m) => m.dispose());
    },
    [materials]
  );

  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    setUniform(materials.sun, 'uTime', t);

    // The sun sits at infinity: always the same direction from the camera
    sunPosition.copy(camera.position).addScaledVector(sunDirection, 820);
    sunRef.current?.position.copy(sunPosition);

    // Lens flare: ghosts along the line from the sun through the screen
    // centre, fading as the sun leaves the frame
    projected.copy(sunPosition).project(camera);
    const inFront = projected.z < 1 && projected.z > -1;
    const centred = Math.max(0, 1 - Math.hypot(projected.x, projected.y) / 1.4);
    const strength = inFront ? centred * centred : 0;
    flaresRef.current?.children.forEach((child, i) => {
      const flare = flares[i];
      ghost.set(-projected.x * flare.at + projected.x, -projected.y * flare.at + projected.y, 0.5);
      ghost.unproject(camera);
      child.position.copy(ghost);
      const distance = ghost.distanceTo(camera.position);
      child.scale.setScalar(flare.size * distance);
      child.visible = strength > 0.01;
      setUniform(materials.flares[i], 'uIntensity', strength * (theme === 'light' ? 0.25 : 0.55));
    });
  });

  return (
    <group>
      <mesh
        ref={sunRef}
        material={materials.sun}
        scale={150}
        renderOrder={-5}
        frustumCulled={false}
      >
        <planeGeometry />
      </mesh>
      <group ref={flaresRef}>
        {materials.flares.map((material, i) => (
          <mesh key={i} material={material} renderOrder={20} frustumCulled={false}>
            <planeGeometry />
          </mesh>
        ))}
      </group>
    </group>
  );
}
