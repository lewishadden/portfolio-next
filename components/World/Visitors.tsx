'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';

import { marks, maxShips, sectorTime, shipAt, ships, useSector } from '@/utils/live/sector';

import { asGlow } from './materials';
import { ModelBoundary, useGlb } from './Model';
import { useThemedMaterials } from './stationHooks';
import { precompile, uploadTextures, useWarmupTask } from './warmup';
import { useWorldMode } from './worldMode';

import type { RootState } from '@react-three/fiber';
import type { Camera, Object3D } from 'three';
import type { Pose } from '@/utils/live/protocol';
import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   Other visitors in free roam (utils/live/sector), each a courier shuttle
   flying where they fly. One instanced model, always the light build (a
   ship is rarely more than a few dozen pixels), fetched only once there is
   somebody to draw. They come and go through a dither rather than by
   transparency, so they stay solid, lit and sorted like everything else.
   ------------------------------------------------------------------ */

const shipUrl = '/static/models/heroes/sd/ship.glb';
/** Nose to tail, in world units: a station is about ten across */
const shipLength = 3;
/** Never nearer to the camera than this: a ship that would be slides round it */
const clearance = 6;
/** Flying through one another, the other ship isn't drawn at all */
const overlap = 2;
/** Seconds to come or go */
const fadeTime = 1.2;
/** Further than this in one step is a jump, not flying: it goes out and comes back there */
const jump = 30;
/** How steeply a ship leans into its turns, and at most (radians) */
const bankPerRate = 0.4;
const maxBank = 0.75;

/** The model's nose is at -X; ships fly towards -Z, as the camera looks */
const noseAhead = new Matrix4().makeRotationY(-Math.PI / 2);

/* ----------------- Lights ----------------- */

/**
 * In the ship's own space, one long: red to port, green to starboard, a
 * white strobe on top, and the engines. Sizes are world units; `least` is the
 * fewest pixels it shrinks to, so a ship far off is still a light in the sky
 */
const lights = [
  { at: [-0.385, 0.015, 0.1], color: '#ff3b30', size: 0.32, least: 2.2, strobe: false },
  { at: [0.385, 0.015, 0.1], color: '#2fe06b', size: 0.32, least: 2.2, strobe: false },
  { at: [0, 0.15, 0.2], color: '#ffffff', size: 0.5, least: 3, strobe: true },
  { at: [0, 0.01, 0.5], color: '#ffd9a8', size: 0.75, least: 2.4, strobe: false },
];
const engine = lights.length - 1;
/** The strobe: a short flash well under three times a second, each ship at its own moment */
const strobeEvery = 1.5;
const strobeFor = 0.12;

const buildMaterials = () => ({
  lights: asGlow(
    new ShaderMaterial({
      uniforms: { uScale: { value: 1 }, uLight: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute vec3 aGlow;
        uniform float uScale;
        varying vec3 vColor;
        varying float vPower;
        void main() {
          vColor = aColor;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          float apparent = aGlow.x * uScale / max(-view.z, 0.1);
          gl_PointSize = clamp(apparent, aGlow.y, 64.0);
          // Held at its smallest size, a light further off is a fainter one
          vPower = aGlow.z * clamp(0.35 + 0.65 * apparent / aGlow.y, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying vec3 vColor;
        varying float vPower;
        void main() {
          float d = clamp(length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
          float core = smoothstep(0.4, 0.1, d);
          float halo = (1.0 - d) * (1.0 - d);
          float alpha = clamp(core + halo * 0.45, 0.0, 1.0) * clamp(vPower, 0.0, 1.0);
          vec3 color = mix(vColor, vec3(1.0), core * 0.55) * mix(1.8, 1.0, uLight);
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  ),
});

function createLights(material: ShaderMaterial) {
  const count = maxShips * lights.length;
  const geometry = new BufferGeometry();
  const moving = (size: number) =>
    new BufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', moving(3));
  geometry.setAttribute('aGlow', moving(3));
  const colors = new Float32Array(count * 3);
  const color = new Color();
  for (let i = 0; i < count; i++) {
    color.set(lights[i % lights.length].color).toArray(colors, i * 3);
  }
  geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  geometry.setDrawRange(0, 0);
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

/* ----------------- Hulls ----------------- */

/** Lets each instance come and go: pixels drop out in a fine, even pattern */
function dithered(source: MeshStandardMaterial) {
  const material = source.clone();
  // Out where the fog would swallow a ship, its lights still have to belong to something
  material.fog = false;
  material.envMapIntensity = 1;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      'attribute float aFade;\nvarying float vFade;\nvoid main() {\nvFade = aFade;'
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vFade;\nvoid main() {')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (grain >= vFade) discard;`
      );
  };
  material.customProgramCacheKey = () => 'visitor-ship';
  return material;
}

/** The model as instances, and the transform that puts it nose first at the size of a ship */
function createHulls(scene: Object3D) {
  let source: Mesh | null = null;
  scene.updateMatrixWorld();
  scene.traverse((child) => {
    if (!source && (child as Mesh).isMesh) source = child as Mesh;
  });
  if (!source) return null;
  const mesh = source as Mesh;
  // Its own geometry, so it can carry instance attributes, over the same buffers
  const geometry = new BufferGeometry();
  geometry.setIndex(mesh.geometry.index);
  for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
    geometry.setAttribute(name, attribute);
  }
  const fades = new InstancedBufferAttribute(new Float32Array(maxShips), 1);
  fades.setUsage(DynamicDrawUsage);
  geometry.setAttribute('aFade', fades);
  const hulls = new InstancedMesh(
    geometry,
    dithered(mesh.material as MeshStandardMaterial),
    maxShips
  );
  hulls.instanceMatrix.setUsage(DynamicDrawUsage);
  hulls.frustumCulled = false;
  hulls.count = 0;
  const fit = new Matrix4()
    .makeScale(shipLength, shipLength, shipLength)
    .multiply(noseAhead)
    .multiply(mesh.matrixWorld);
  return { hulls, fades, fit };
}

/* ----------------- Flying them ----------------- */

interface Flown {
  id: string;
  position: Vector3;
  heading: number;
  pitch: number;
  roll: number;
  speed: number;
  fade: number;
  /** When its strobe goes off, in its own time */
  phase: number;
}

const pose: Pose = [0, 0, 0, 0, 0];
const at = new Vector3();
const away = new Vector3();
const drawn = new Vector3();
const turn = new Quaternion();
const angles = new Euler(0, 0, 0, 'YXZ');
const matrix = new Matrix4();
const placed = new Matrix4();
const unit = new Vector3(1, 1, 1);
const view = new Vector3();

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function createFleet() {
  const slots: (Flown | null)[] = Array.from({ length: maxShips }, () => null);

  /** Gives each ship a place among the instances; the ones there is no room for wait */
  const assign = () => {
    for (const id of ships.keys()) {
      if (slots.some((slot) => slot?.id === id)) continue;
      const free = slots.indexOf(null);
      if (free < 0) return;
      slots[free] = {
        id,
        position: new Vector3(Infinity, 0, 0),
        heading: 0,
        pitch: 0,
        roll: 0,
        speed: 0,
        fade: 0,
        phase: free * 0.37,
      };
    }
  };

  /** Moves one ship on by a frame. False once it has gone, and can be forgotten */
  const fly = (flown: Flown, t: number, dt: number, still: boolean, camera: Camera) => {
    const ship = ships.get(flown.id);
    if (!ship) return false;
    const rate = shipAt(ship, t, pose);
    at.set(pose[0], pose[1], pose[2]);
    const step = flown.position.distanceTo(at);
    // Too far for one step: go out here, then come back there
    const jumped = !(step < jump);
    const wanted = ship.gone || jumped ? 0 : 1;
    flown.fade = MathUtils.clamp(flown.fade + (wanted ? dt : -dt) / fadeTime, 0, 1);
    if (jumped && flown.fade <= 0) {
      flown.position.copy(at);
      flown.heading = pose[3];
      flown.pitch = pose[4];
      flown.roll = 0;
      flown.speed = 0;
    } else if (!jumped) {
      const ease = 1 - Math.exp(-14 * dt);
      flown.position.lerp(at, ease);
      flown.heading += wrap(pose[3] - flown.heading) * ease;
      flown.pitch += (pose[4] - flown.pitch) * ease;
      const bank = still ? 0 : MathUtils.clamp(-rate * bankPerRate, -maxBank, maxBank);
      flown.roll = MathUtils.damp(flown.roll, bank, 3, dt);
      flown.speed = MathUtils.damp(flown.speed, (step * ease) / Math.max(dt, 1e-3), 4, dt);
    }
    // Two visitors often set off from the same spot: keep a ship off the camera
    away.subVectors(flown.position, camera.position);
    const distance = away.length();
    if (distance < clearance) {
      if (distance < 1e-3) away.set(1, 0, 0);
      drawn.copy(camera.position).addScaledVector(away.normalize(), clearance);
    } else drawn.copy(flown.position);
    return !(ship.gone && flown.fade <= 0);
  };

  /** How much of a ship shows: none of one we are flying through */
  const showing = (flown: Flown, camera: Camera) => {
    const distance = flown.position.distanceTo(camera.position);
    return flown.fade * MathUtils.smoothstep(distance, overlap, clearance);
  };

  return { slots, assign, fly, showing };
}

function mark(i: number, on: boolean, camera: Camera) {
  const target = marks[i];
  target.on = on;
  if (!on) return;
  target.distance = camera.position.distanceTo(drawn);
  view.copy(drawn).applyMatrix4(camera.matrixWorldInverse);
  const ahead = view.z < 0;
  const length = Math.hypot(view.x, view.y) || 1;
  const [side, rise] = [view.x / length, view.y / length];
  view.applyMatrix4(camera.projectionMatrix);
  target.inView = ahead && Math.abs(view.x) < 1 && Math.abs(view.y) < 1;
  target.x = target.inView ? view.x : side;
  target.y = target.inView ? view.y : rise;
}

type Hull = NonNullable<ReturnType<typeof createHulls>>;

/** One frame: moves every ship and writes its hull, its lights and its mark in the HUD */
function drawFleet(
  { slots, assign, fly, showing }: ReturnType<typeof createFleet>,
  { hulls, fades, fit }: Hull,
  glows: Points<BufferGeometry, ShaderMaterial>,
  state: RootState,
  dt: number
) {
  const { camera, viewport, size: canvas } = state;
  const now = state.clock.elapsedTime;
  const still = state.frameloop === 'demand';
  const t = sectorTime();
  const places = glows.geometry.getAttribute('position') as BufferAttribute;
  const powers = glows.geometry.getAttribute('aGlow') as BufferAttribute;
  // One world unit, one away, in pixels of the canvas
  glows.material.uniforms.uScale.value =
    (canvas.height * viewport.dpr * camera.projectionMatrix.elements[5]) / 2;

  assign();
  let count = 0;
  slots.forEach((flown, i) => {
    if (!flown) return;
    if (!fly(flown, t, dt, still, camera)) {
      ships.delete(flown.id);
      slots[i] = null;
      mark(i, false, camera);
      return;
    }
    const shown = showing(flown, camera);
    mark(i, shown > 0.5, camera);
    turn.setFromEuler(angles.set(flown.pitch, -flown.heading, flown.roll));
    matrix.compose(drawn, turn, unit);
    hulls.setMatrixAt(count, placed.multiplyMatrices(matrix, fit));
    fades.setX(count, shown);
    const flash = (now + flown.phase * strobeEvery) % strobeEvery < strobeFor;
    lights.forEach(({ at: spot, size, least, strobe }, light) => {
      const index = count * lights.length + light;
      view.fromArray(spot).multiplyScalar(shipLength).applyMatrix4(matrix);
      places.setXYZ(index, view.x, view.y, view.z);
      let power = 0.9;
      if (strobe) power = still ? 0.5 : flash ? 1 : 0.06;
      else if (light === engine) power = 0.25 + 0.75 * Math.min(flown.speed / 30, 1);
      powers.setXYZ(index, size, least * viewport.dpr, power * shown);
    });
    count += 1;
  });

  hulls.count = count;
  hulls.visible = count > 0;
  glows.visible = count > 0;
  glows.geometry.setDrawRange(0, count * lights.length);
  if (!count) return;
  hulls.instanceMatrix.needsUpdate = true;
  fades.needsUpdate = true;
  places.needsUpdate = true;
  powers.needsUpdate = true;
}

function Fleet({ theme }: { theme: WorldTheme }) {
  const { scene: model } = useGlb(shipUrl);
  const { gl, scene, camera } = useThree();
  const track = useWarmupTask();
  const materials = useThemedMaterials(buildMaterials, theme);
  const [ready, setReady] = useState(false);
  const fleet = useRef<ReturnType<typeof createFleet> | null>(null);
  const hull = useMemo(() => createHulls(model), [model]);
  const glows = useMemo(() => createLights(materials.lights), [materials]);

  // Compiled and uploaded before a ship is first drawn
  useEffect(() => {
    if (!hull) return;
    let active = true;
    track(
      precompile(gl, hull.hulls, camera, scene)
        .then(() => precompile(gl, glows, camera, scene))
        .then(() => uploadTextures(gl, hull.hulls))
        .then(() => {
          if (active) setReady(true);
        })
    );
    return () => {
      active = false;
    };
  }, [hull, glows, gl, camera, scene, track]);

  useEffect(
    () => () => {
      // The buffers and textures are the model's own, which stays loaded
      hull?.hulls.dispose();
      (hull?.hulls.material as MeshStandardMaterial | undefined)?.dispose();
    },
    [hull]
  );
  useEffect(() => () => glows.geometry.dispose(), [glows]);
  useEffect(
    () => () => {
      for (const target of marks) target.on = false;
    },
    []
  );

  useFrame((state, delta) => {
    if (!hull || !ready) return;
    drawFleet((fleet.current ??= createFleet()), hull, glows, state, Math.min(delta, 0.1));
  });

  if (!hull || !ready) return null;
  return (
    <>
      <primitive object={hull.hulls} />
      <primitive object={glows} />
    </>
  );
}

/** Nothing at all, not even a download, until somebody else is flying */
export function Visitors({ theme }: { theme: WorldTheme }) {
  const { mode } = useWorldMode();
  const { others } = useSector();
  const [met, setMet] = useState(false);
  if (mode === 'explore' && others > 0 && !met) setMet(true);
  if (!met) return null;
  return (
    <ModelBoundary fallback={null}>
      <Suspense fallback={null}>
        <Fleet theme={theme} />
      </Suspense>
    </ModelBoundary>
  );
}
