'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Group, ShaderMaterial, Texture, Vector4 } from 'three';

import { Model } from '../Model';
import { loadPlate, plateGlsl } from '../Nebula';
import { Antenna, NavLights, SolarArray } from '../parts';
import { StationScope } from '../power';
import {
  createReaction,
  easeInOut,
  stepReaction,
  trickProgress,
  useReactionHandlers,
} from '../reaction';
import { StationHull } from '../StationHull';
import { skyUrl } from '../skies';
import { stationInRange, useLite, useThemedMaterials } from '../stationHooks';
import { stationModels, stationPositions } from '../stations';
import { setUniform } from '../utils';
import { useWarmupTask } from '../warmup';

import type { NavLight } from '../parts';
import type { WorldTheme } from '../utils';

const astronautTip = { label: 'Hello from Peterborough 👋', sub: 'Click for a barrel roll' };

const hubLights: NavLight[] = [
  // Wing tips (port red, starboard green), mast and keel strobes, hull accents
  { position: [-11.3, 0.5, 0], kind: 'red' },
  { position: [11.3, 0.5, 0], kind: 'green' },
  { position: [0.5, 6.35, 0.4], kind: 'white' },
  { position: [0, -3.7, 0], kind: 'white', phase: 0.8 },
  { position: [2.1, 1.8, 2.3], kind: 'cyan' },
  { position: [-2.2, -1.2, 2.4], kind: 'violet' },
];

/** Seconds the astronaut's barrel roll takes (the portal ripples with it) */
const rollTime = 1.2;

/**
 * What the gate opens onto: another station's sky, bent round the rim the
 * way a mass bends light (after Interstellar's wormhole), so it reads as a
 * window onto somewhere else rather than a glowing disc. A click on the
 * astronaut sends a ripple out across it.
 */
function createGateMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uFar: { value: null },
      uFarAt: { value: new Vector4(0, 0, 0.9, 1) },
      uFarBase: { value: new Color('#05070d') },
      uTime: { value: 0 },
      uRipple: { value: 0 },
      uCharge: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vRight;
      varying vec3 vUp;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vRight = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vUp = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      ${plateGlsl}
      uniform sampler2D uFar;
      uniform vec4 uFarAt;
      uniform vec3 uFarBase;
      uniform float uTime, uRipple, uCharge;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vRight;
      varying vec3 vUp;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        vec2 out2 = r > 0.0001 ? p / r : vec2(0.0);
        // A ripple running out from the middle after a click
        float front = r - uRipple * 1.25;
        float wave = uRipple > 0.0
          ? sin(front * 26.0) * exp(-front * front * 26.0) * (1.0 - uRipple)
          : 0.0;
        // Flat through the middle, wrapping hard round the rim
        float rim = r * r * r * r;
        float bend = 0.18 * r + 1.5 * rim * rim + wave * 0.14;
        vec3 view = normalize(vWorld - cameraPosition);
        vec3 dir = normalize(view + (vRight * out2.x + vUp * out2.y) * bend);
        vec3 col = plate(uFar, uFarAt, uFarBase, dir);
        // Light gathers in a thin line where the two skies meet
        col *= 1.0 + 2.2 * rim * rim;
        col += col * abs(wave) * 2.0;
        float edge = smoothstep(1.0, 0.985, r);
        gl_FragColor = vec4(col * clamp(uCharge, 0.25, 1.4), edge);
      }
    `,
    transparent: true,
    depthWrite: true,
    toneMapped: false,
  });
}

const buildMaterials = () => ({ gate: createGateMaterial() });

/** Which sky lies beyond the gate: cool and quiet behind a white suit; at dawn, deep space */
const beyond: Record<WorldTheme, { plate: string; base: string; exposure: number }> = {
  dark: { plate: 'projects', base: '#05070d', exposure: 0.95 },
  light: { plate: 'home', base: '#04090f', exposure: 0.95 },
};

function openGate(material: ShaderMaterial, map: Texture, view: (typeof beyond)[WorldTheme]) {
  setUniform(material, 'uFar', map);
  setUniform(material, 'uFarBase', view.base);
  (material.uniforms.uFarAt.value as Vector4).z = view.exposure;
}

/** `/` — astronaut coder floating in front of an energy portal */
export function HomeStation({ theme }: { theme: WorldTheme }) {
  const groupRef = useRef<Group>(null);
  const floatRef = useRef<Group>(null);
  const hubRef = useRef<Group>(null);
  const materials = useThemedMaterials(buildMaterials, theme, 'home');
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, astronautTip, rollTime);

  const gl = useThree((state) => state.gl);
  const lite = useLite();
  const track = useWarmupTask();
  useEffect(() => {
    const view = beyond[theme];
    track(
      loadPlate(gl, skyUrl(view.plate, lite)).then(({ map }) => openGate(materials.gate, map, view))
    );
  }, [gl, lite, theme, materials, track]);

  useFrame(({ camera, clock }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'home')) return;
    const t = clock.elapsedTime;
    const r = reaction.current;
    stepReaction(r, t, Math.min(delta, 0.05));
    setUniform(materials.gate, 'uTime', t);
    // The gate ripples with the barrel roll
    setUniform(materials.gate, 'uRipple', Math.max(trickProgress(r, rollTime * 1.6), 0));

    const float = floatRef.current;
    if (float) {
      // Watches the pointer, leans in when hovered, barrel-rolls when clicked
      const roll = trickProgress(r, rollTime);
      const hop = roll >= 0 ? Math.sin(roll * Math.PI) * 0.55 : 0;
      float.position.y = Math.sin(t * 0.9) * 0.18 + r.amount * 0.12 + hop;
      float.rotation.y = -0.5 + Math.sin(t * 0.25) * 0.12 + r.yaw * 0.6;
      float.rotation.x = -r.pitch * 0.3 - r.amount * 0.12;
      float.rotation.z =
        Math.sin(t * 0.6) * 0.06 +
        Math.sin(t * 7) * 0.035 * r.amount +
        (roll >= 0 ? easeInOut(roll) * Math.PI * 2 : 0);
      float.scale.setScalar(1 + r.amount * 0.05);
    }
    if (hubRef.current) hubRef.current.rotation.y = 0.7 + t * 0.085;
  });

  return (
    <StationScope station="home">
      <group ref={groupRef} position={stationPositions.home}>
        <group rotation={[0.12, -0.3, 0]} position={[0, 0, -1.6]}>
          <mesh material={materials.gate}>
            <circleGeometry args={[2.74, 128]} />
          </mesh>
        </group>

        {/* The gateway hub the astronaut has stepped out of */}
        <group position={[4.2, 3.1, -16]} rotation={[0.16, 0, -0.1]}>
          <group ref={hubRef}>
            <StationHull station="home" height={7.2} theme={theme} />
            {/* Wings tilted towards the sun (and the visitor) */}
            <SolarArray
              position={[3.3, 0.5, 0]}
              rotation={[1.15, 0, 0]}
              length={8}
              width={1.8}
              panels={5}
            />
            <group position={[-3.3, 0.5, 0]} rotation={[0, Math.PI, 0]}>
              <SolarArray rotation={[-1.15, 0, 0]} length={8} width={1.8} panels={5} />
            </group>
            <Antenna position={[0.5, 3.5, 0.4]} height={2.8} dish={0.75} />
            <NavLights lights={hubLights} />
          </group>
        </group>

        <group ref={floatRef} {...handlers}>
          <Model url={stationModels.home!} height={3.5} theme={theme} />
        </group>
      </group>
    </StationScope>
  );
}
