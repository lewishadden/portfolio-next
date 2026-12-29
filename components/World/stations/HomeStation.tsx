'use client';

import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  Vector4,
} from 'three';

import { Astronaut, lid } from '../astronaut';

import { Model } from '../Model';
import { holdPlate, loadPlate, plateGlsl } from '../Nebula';
import { Antenna, NavLights, SolarArray } from '../parts';
import { offerAnchor, opening, openingWanted, turnRound } from '../opening';
import { StationScope } from '../power';
import { createReaction, stepReaction, trickProgress, useReactionHandlers } from '../reaction';
import { StationHull } from '../StationHull';
import { skyUrl } from '../skies';
import { stationInRange, useLite, useThemedMaterials } from '../stationHooks';
import { heroUrl, stationPositions } from '../stations';
import { setUniform } from '../utils';
import { queueUpload, useWarmupTask } from '../warmup';

import { HomeFilm } from './HomeFilm';

import type { NavLight } from '../parts';
import type { Anchor } from '../opening';
import type { WorldContent } from '../types';
import type { WorldTheme } from '../utils';

const astronautTip = { label: 'Hello from Peterborough', sub: 'Click for a wave' };

const hubLights: NavLight[] = [
  // Wing tips (port red, starboard green), mast and keel strobes, hull accents
  { position: [-11.3, 0.5, 0], kind: 'red' },
  { position: [11.3, 0.5, 0], kind: 'green' },
  { position: [0.5, 6.35, 0.4], kind: 'white' },
  { position: [0, -3.7, 0], kind: 'white', phase: 0.8 },
  { position: [2.1, 1.8, 2.3], kind: 'cyan' },
  { position: [-2.2, -1.2, 2.4], kind: 'violet' },
];

/** Seconds the astronaut spends waving back (the gate ripples with it) */
const waveTime = 3.2;
/** Seconds to get the hand up, and back to the keys */
const raise = 0.55;

const invisible = new MeshBasicMaterial();

/** Radius of the opening the other sky shows through */
const gateRadius = 2.5;

function prepareGate(model: Object3D) {
  model.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
    // Painted panels, not chrome: the scan reads its paint as bare metal
    const { material } = child as Mesh;
    if (material instanceof MeshStandardMaterial) material.metalness = 0.5;
  });
}

/** The page as the laptop shows it in the opening shot (scripts/capture-laptop.mjs) */
const laptopPicture: Record<WorldTheme, string> = {
  dark: '/static/skies/laptop-dark.avif',
  light: '/static/skies/laptop-light.avif',
};
/** Turned away, so the laptop's screen faces the page's camera */
const awayYaw = 2.85;
/** And drawn forward, clear of the gate: turned round, the laptop would poke through it */
const awayForward = 2.6;

/** Where the laptop's screen is as the opening begins, with the astronaut turned away */
function findScreen(astronaut: Astronaut, float: Group | null): Anchor | null {
  const { screen } = astronaut;
  if (!screen || !float) return null;
  float.position.set(0, 0, awayForward);
  float.rotation.set(0, awayYaw, 0);
  float.updateMatrixWorld(true);
  const turn = screen.getWorldQuaternion(new Quaternion());
  const scale = screen.getWorldScale(new Vector3()).x;
  return {
    position: screen.getWorldPosition(new Vector3()),
    normal: new Vector3(0, 0, 1).applyQuaternion(turn),
    up: new Vector3(0, 1, 0).applyQuaternion(turn),
    width: lid.width * scale,
    height: lid.height * scale,
  };
}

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
export function HomeStation({ theme, content }: { theme: WorldTheme; content: WorldContent }) {
  const groupRef = useRef<Group>(null);
  const floatRef = useRef<Group>(null);
  const hubRef = useRef<Group>(null);
  const ringRef = useRef<Group>(null);
  const lite = useLite();
  const materials = useThemedMaterials(buildMaterials, theme, 'home');
  const [astronaut] = useState(() => new Astronaut('HADDEN', true));
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, astronautTip, waveTime);

  const gl = useThree((state) => state.gl);
  const track = useWarmupTask();
  useEffect(() => {
    const view = beyond[theme];
    const url = skyUrl(view.plate, lite);
    const release = holdPlate(url);
    track(loadPlate(gl, url).then(({ map }) => openGate(materials.gate, map, view)));
    return release;
  }, [gl, lite, theme, materials, track]);

  // The opening shot starts inside the laptop, whose screen shows this page
  const [opens] = useState(openingWanted);
  useEffect(() => {
    if (!opens) return;
    track(
      new TextureLoader().loadAsync(laptopPicture[theme]).then(async (picture) => {
        picture.colorSpace = SRGBColorSpace;
        await queueUpload(gl, picture);
        astronaut.show(picture);
      })
    );
    return offerAnchor(() => findScreen(astronaut, floatRef.current));
  }, [opens, astronaut, theme, gl, track]);

  useFrame(({ camera, clock }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'home')) return;
    const t = clock.elapsedTime;
    const r = reaction.current;
    stepReaction(r, t, Math.min(delta, 0.05));
    setUniform(materials.gate, 'uTime', t);
    // The gate ripples as it notices the visitor
    setUniform(materials.gate, 'uRipple', Math.max(trickProgress(r, 1.9), 0));

    const float = floatRef.current;
    if (float) {
      // Weightless: a slow bob and roll, leaning towards whoever is looking
      float.position.y = Math.sin(t * 0.62) * 0.12 + r.amount * 0.05;
      float.rotation.y = -0.62 + Math.sin(t * 0.21) * 0.07 + r.yaw * 0.18;
      float.rotation.x = Math.sin(t * 0.33 + 1) * 0.03 - r.pitch * 0.05;
      float.rotation.z = 0.06 + Math.sin(t * 0.27) * 0.035;
      // The opening: back to the visitor, then round to face them, waving
      const shot = opening.progress;
      if (shot >= 0) {
        const round = turnRound(shot);
        float.rotation.y = MathUtils.lerp(awayYaw, float.rotation.y + Math.PI * 2, round);
        float.rotation.x *= round;
        float.rotation.z *= round;
        float.position.y *= round;
        float.position.z = awayForward * (1 - round);
        if (shot > 0.6 && t - r.trickAt > waveTime) r.trickAt = t;
      }
      // Stops typing to wave, then gets back to it
      const wave = trickProgress(r, waveTime) * waveTime;
      const up =
        wave < 0
          ? 0
          : MathUtils.smoothstep(wave, 0, raise) *
            (1 - MathUtils.smoothstep(wave, waveTime - raise * 1.4, waveTime));
      astronaut.act({
        t,
        from: 'typing',
        to: 'wave',
        blend: up,
        yaw: r.yaw,
        pitch: r.pitch,
        typing: 1 - up,
        waving: up,
        life: 1,
      });
    }
    // The ring turns slowly about its own axis
    if (ringRef.current) ringRef.current.rotation.z = t * 0.02;
    if (hubRef.current) hubRef.current.rotation.y = 0.7 + t * 0.085;
  });

  return (
    <StationScope station="home">
      <group ref={groupRef} position={stationPositions.home}>
        <group rotation={[0.12, -0.3, 0]} position={[0, 0, -1.9]}>
          <mesh material={materials.gate} position={[0, 0, -0.1]}>
            <circleGeometry args={[gateRadius, 128]} />
          </mesh>
          <group ref={ringRef}>
            <Model
              url={heroUrl('gate', lite)}
              height={gateRadius * 2.62}
              facing={0}
              whole
              theme={theme}
              placeholder={false}
              prepare={prepareGate}
              envIntensity={0.85}
            />
          </group>
        </group>

        <HomeFilm film={content.film} projects={content.projects} theme={theme} />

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

        <group ref={floatRef}>
          <Model
            url={heroUrl('astronaut', lite)}
            height={4.7}
            facing={0}
            whole
            theme={theme}
            prepare={astronaut.prepare}
          />
          {/* What the pointer finds: ray-testing a skinned suit costs too much */}
          <mesh visible={false} material={invisible} position={[0, 0.25, 0.4]} {...handlers}>
            <capsuleGeometry args={[0.95, 1.5, 4, 12]} />
          </mesh>
        </group>
      </group>
    </StationScope>
  );
}
