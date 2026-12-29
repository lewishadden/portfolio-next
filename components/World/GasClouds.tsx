'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Color,
  CustomBlending,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector3,
} from 'three';

import { skies } from './skies';
import { sunDirection } from './sky';
import { quadCorners, quadIndex } from './Starfield';
import { navigableStations, stationPositions } from './routes';
import { seededRandom, setUniform } from './utils';
import { queueUpload, useWarmupTask } from './warmup';
import { worldStore } from './worldStore';

import type { InstancedBufferGeometry, WebGLRenderer } from 'three';
import type { QualityTier } from './quality';
import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   Banks of nebula between the stations, to fly through. Each bank is a
   dozen or so overlapping wisps at different depths, cut from one
   painted sheet of four, so a flight has real parallax and real walls
   of dust rushing past rather than only a sky behind it. The wisps are
   lit from the sun's side, coloured by the skies at either end of the
   lane, and both glow and hide what is behind them, as dust does (over
   the light theme's dawn they are simply clouds).

   At rest they thin out to a distant haze, so nothing drifts across the
   page's copy; they thicken as the camera gathers speed. They fade as
   they reach the lens and into the distance, and keep clear of every
   station. Ones that can't be seen collapse to nothing in the vertex
   shader, so they cost no fill.
   ------------------------------------------------------------------ */

/** Wisps keep at least this far from a station's centre (its pages are framed from ~11 out) */
const clearance = 26;
const wispsPerBank = 9;
/** Which quarters of the sheet to use, and how often: the plume (0) reads as smoke, so it sits out */
const kinds = [1, 1, 2, 3];

/** Where the wisps sit: in banks beside (and across) each lane from one station to the next */
function placeWisps(count: number) {
  const random = seededRandom(61);
  const spread = () => (random() + random() + random()) / 1.5 - 1;
  const centres = new Float32Array(count * 3);
  const looks = new Float32Array(count * 4);
  const lanes = new Float32Array(count * 2);
  const pairs = navigableStations.slice(1).map((key, i) => [navigableStations[i], key] as const);
  const from = new Vector3();
  const to = new Vector3();
  const bank = new Vector3();
  const point = new Vector3();
  const side = new Vector3();
  const up = new Vector3(0, 1, 0);
  let placed = 0;
  for (let attempt = 0; placed < count && attempt < count * 6; attempt++) {
    const lane = attempt % pairs.length;
    from.fromArray(stationPositions[pairs[lane][0]]);
    to.fromArray(stationPositions[pairs[lane][1]]);
    const along = 0.3 + random() * 0.4;
    side.subVectors(to, from).cross(up).normalize();
    // A bank leans over the lane from one side, so a flight cuts through its edge
    bank
      .lerpVectors(from, to, along)
      .addScaledVector(side, (random() > 0.5 ? 1 : -1) * (6 + random() * 12))
      .addScaledVector(up, spread() * 10);
    const size = 15 + random() * 12;
    for (let i = 0; i < wispsPerBank && placed < count; i++) {
      point.set(spread() * size, spread() * size * 0.5, spread() * size).add(bank);
      const clear = navigableStations.every(
        (key) => point.distanceTo(from.fromArray(stationPositions[key])) > clearance
      );
      if (!clear) continue;
      point.toArray(centres, placed * 3);
      // Size, turn, which wisp of the four, density
      looks.set(
        [
          size * (0.9 + random() * 0.9),
          spread() * 0.9,
          kinds[Math.floor(random() * kinds.length)],
          0.45 + random() * 0.55,
        ],
        placed * 4
      );
      // Which lane, and how far along it: the colour drifts from one sky to the next
      lanes.set([lane, MathUtils.clamp(along + spread() * 0.25, 0, 1)], placed * 2);
      placed++;
    }
  }
  return { centres, looks, lanes, placed };
}

const stationCount = navigableStations.length;

const vertexShader = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uGas[${stationCount}];
  uniform float uStrength;
  attribute vec3 aCentre;
  attribute vec4 aLook;
  attribute vec2 aLane;
  varying vec2 vUv;
  varying vec2 vAt;
  varying vec2 vSun;
  varying float vFade;
  varying vec3 vGas;
  void main() {
    vec4 centre = modelViewMatrix * vec4(aCentre, 1.0);
    float size = aLook.x;
    float away = length(centre.xyz);
    // Thins as it reaches the lens, and into the haze
    vFade = smoothstep(size * 0.1, size * 0.55, away) * (1.0 - smoothstep(95.0, 170.0, away));
    vFade *= aLook.w * uStrength;
    if (vFade < 0.004 || centre.z > size) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float c = cos(aLook.y);
    float s = sin(aLook.y);
    mat2 turn = mat2(c, s, -s, c);
    vUv = position.xy;
    // Its quarter of the sheet
    vec2 cell = vec2(mod(aLook.z, 2.0), floor(aLook.z * 0.5));
    vAt = (cell + position.xy * 0.5 + 0.5) * 0.5;
    // The sheet is lit from the left: how far the real sun is round from that
    vSun = normalize((uSun.xy + 1e-4) * turn);
    int lane = int(aLane.x);
    vGas = mix(uGas[lane], uGas[lane + 1], smoothstep(0.25, 0.75, aLane.y));
    centre.xy += turn * position.xy * size;
    gl_Position = projectionMatrix * centre;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uSheet;
  uniform float uLight;
  varying vec2 vUv;
  varying vec2 vAt;
  varying vec2 vSun;
  varying float vFade;
  varying vec3 vGas;
  void main() {
    float r = dot(vUv, vUv);
    float dust = texture2D(uSheet, vAt).r * smoothstep(1.0, 0.55, r);
    if (dust < 0.01) discard;
    // Brighter towards the sun, darker and warmer away from it
    float lit = 0.62 + 0.38 * dot(vUv, vSun);
    float body = smoothstep(0.0, 0.7, dust);
    vec3 col = vGas * (0.35 + 0.9 * dust) * lit;
    col = mix(col, vGas * mix(0.82, 1.0, lit), uLight);
    float alpha = body * vFade;
    // Premultiplied: it glows a little and hides what is behind it
    gl_FragColor = vec4(col * alpha, alpha * mix(0.8, 1.0, uLight));
  }
`;

const nothing = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
nothing.needsUpdate = true;

let sheet: Promise<Texture> | null = null;

/** The four wisps, as brightness only */
function loadSheet(gl: WebGLRenderer) {
  sheet ??= new TextureLoader().loadAsync('/static/skies/wisps.webp').then(async (texture) => {
    texture.colorSpace = NoColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    await queueUpload(gl, texture);
    return texture;
  });
  sheet.catch(() => (sheet = null));
  return sheet;
}

/** How thick the banks are: a haze at rest, walls of dust at speed */
const strengths: Record<WorldTheme, { rest: number; flying: number }> = {
  dark: { rest: 0.05, flying: 0.62 },
  light: { rest: 0.1, flying: 0.6 },
};

function stepClouds(material: ShaderMaterial, theme: WorldTheme, delta: number) {
  const { rest, flying } = strengths[theme];
  const speed = MathUtils.smoothstep(worldStore.velocity, 4, 34);
  const target = MathUtils.lerp(rest, flying, speed);
  const strength = material.uniforms.uStrength;
  // Quick to thicken, slow to clear
  strength.value = MathUtils.damp(
    strength.value,
    target,
    target > strength.value ? 3 : 1.2,
    Math.min(delta, 0.05)
  );
}

const sunView = new Vector3();

export function GasClouds({
  count,
  theme,
  tier,
}: {
  count: number;
  theme: WorldTheme;
  tier: QualityTier;
}) {
  const gl = useThree((s) => s.gl);
  const track = useWarmupTask();
  const geometryRef = useRef<InstancedBufferGeometry>(null);
  const { centres, looks, lanes, placed } = useMemo(() => placeWisps(count), [count]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uSheet: { value: nothing },
          uSun: { value: new Vector3() },
          uGas: { value: navigableStations.map(() => new Color()) },
          uStrength: { value: 0 },
          uLight: { value: 0 },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        fog: false,
        premultipliedAlpha: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => tint(material, theme), [material, theme]);
  useEffect(() => {
    track(loadSheet(gl).then((texture) => setUniform(material, 'uSheet', texture)));
  }, [gl, material, track]);

  useFrame(({ camera }, delta) => {
    // The sun's direction as seen from the camera, for each wisp's lit side
    sunView.copy(sunDirection).transformDirection(camera.matrixWorldInverse);
    setUniform(material, 'uSun', sunView);
    stepClouds(material, theme, delta);
    // Lower tiers draw fewer: big soft quads are what they can least afford
    const geometry = geometryRef.current;
    const share = tier === 'low' ? 0.3 : tier === 'medium' ? 0.6 : 1;
    if (geometry) geometry.instanceCount = Math.ceil(placed * share);
  });

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-2}>
      <instancedBufferGeometry ref={geometryRef} instanceCount={placed}>
        <bufferAttribute attach="attributes-position" args={[quadCorners, 3]} />
        <bufferAttribute attach="index" args={[quadIndex, 1]} />
        <instancedBufferAttribute attach="attributes-aCentre" args={[centres, 3]} />
        <instancedBufferAttribute attach="attributes-aLook" args={[looks, 4]} />
        <instancedBufferAttribute attach="attributes-aLane" args={[lanes, 2]} />
      </instancedBufferGeometry>
    </mesh>
  );
}

/** Each station's gas takes the colour of its own sky */
function tint(material: ShaderMaterial, theme: WorldTheme) {
  const gas = material.uniforms.uGas.value as Color[];
  navigableStations.forEach((key, i) => gas[i].set(skies[theme][key].gas));
  setUniform(material, 'uLight', theme === 'light' ? 1 : 0);
}
