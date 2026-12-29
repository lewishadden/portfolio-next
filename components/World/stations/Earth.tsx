'use client';

import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Fog,
  Group,
  ImageBitmapLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Quaternion,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Sphere,
  Texture,
  Vector3,
} from 'three';

import { sunDirection, stationSun } from '../sky';
import { useLite, useWide } from '../stationHooks';
import { latLngToVector3, setUniform } from '../utils';
import { queueUpload, useWarmupTask } from '../warmup';
import { setWorldHover, worldStore, worldTip } from '../worldStore';

import { createEarthMaterials } from './earthMaterial';
import { faceGlobe, home, restingView, subsolarPoint } from './earthSun';
import { armTouch, createGlobeDrag, startGlobeDrag, stepGlobeDrag } from './globeDrag';

import type { Intersection, Mesh, Raycaster, WebGLRenderer } from 'three';
import type { WorldTheme } from '../utils';
import type { EarthMaterials } from './earthMaterial';
import type { LatLng } from './earthSun';
import type { GlobeDrag } from './globeDrag';

/* ------------------------------------------------------------------
   The Earth as it is right now: real coastlines, the sun where the real
   one stands, city lights where it is night. Dragging looks round it and
   the day goes with it, so the far side is lit when Britain is dark.
   Maps are built by scripts/optimize-earth.mjs.
   ------------------------------------------------------------------ */

/** What the station's other parts need to know about the globe, updated every frame */
export interface EarthState {
  /** Peterborough, in the station's space */
  home: Vector3;
  /** Clock time a message last landed there (ripples run out from it), -1 for never */
  landedAt: number;
  /** Something is on its way there: turn back to Britain and stay */
  recall: boolean;
}

export const createEarthState = (): EarthState => ({
  home: new Vector3(),
  landedAt: -1,
  recall: false,
});

const homeDirection = latLngToVector3(home.lat, home.lng, 1).normalize();
/** Seconds the ripples of a landing take */
const rippleTime = 2.4;
/** The globe leans a little off upright, like the axis it stands for */
const roll = 0.14;
/** Which way the camera is from the globe at rest: a little to its left on wide layouts */
const towardsCamera = {
  wide: new Vector3(-0.28, -0.03, 0.96).normalize(),
  narrow: new Vector3(0, -0.04, 1).normalize(),
};
/** The light theme is always daylight: the dawn sun, brought round to light most of the globe */
const daylight = sunDirection.clone().lerp(towardsCamera.wide, 0.48).normalize();

const sun: LatLng = { lat: 0, lng: 0 };
const view: LatLng = { lat: 0, lng: 0 };
const facing = new Quaternion();
const sunOnGlobe = new Vector3();

/** Where the sun stands over the station now, with the globe at rest */
function placeSun(out: Vector3) {
  subsolarPoint(Date.now(), sun);
  faceGlobe(restingView(sun, view), towardsCamera.wide, roll, facing);
  return latLngToVector3(sun.lat, sun.lng, 1, out).applyQuaternion(facing).normalize();
}
// In place before the sky is filtered into reflections, which hold a sun too (Nebula.tsx)
stationSun.contact = placeSun(new Vector3());

const loader = new ImageBitmapLoader().setOptions({
  imageOrientation: 'flipY',
  premultiplyAlpha: 'none',
  colorSpaceConversion: 'none',
});

const mapNames = ['day', 'data', 'clouds'] as const;
export const earthMaps = (lite: boolean) =>
  mapNames.map((name) => `/static/earth/${lite ? 'sd' : 'hd'}/${name}.avif`);

async function loadMap(gl: WebGLRenderer, url: string, colour: boolean) {
  const map = new Texture(await loader.loadAsync(url));
  map.flipY = false;
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  if (colour) map.colorSpace = SRGBColorSpace;
  else map.format = RedFormat;
  map.needsUpdate = true;
  await queueUpload(gl, map);
  return map;
}

/** Loads the globe's maps into its material, one upload a frame; it shows plain sea until then */
function useEarthMaps({ uniforms }: EarthMaterials) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const lite = useLite();
  const track = useWarmupTask();
  const ready = useRef(false);

  useEffect(() => {
    let active = true;
    const maps: Texture[] = [];
    track(
      Promise.all(
        earthMaps(lite).map((url, i) =>
          loadMap(gl, url, i === 0).then((map) => {
            if (active) maps.push(map);
            else map.dispose();
            return map;
          })
        )
      ).then(([day, data, clouds]) => {
        if (!active) return;
        uniforms.uDay.value = day;
        uniforms.uData.value = data;
        uniforms.uClouds.value = clouds;
        ready.current = true;
        invalidate();
      })
    );
    return () => {
      active = false;
      maps.forEach((map) => {
        map.dispose();
        (map.image as ImageBitmap | null)?.close?.();
      });
    };
  }, [gl, lite, track, uniforms, invalidate]);

  return ready;
}

const ball = new Sphere();
const hit = new Vector3();

/** The pointer against the globe as a true sphere, not triangle by triangle */
function raycastGlobe(this: Mesh, raycaster: Raycaster, hits: Intersection[]) {
  ball.center.setFromMatrixPosition(this.matrixWorld);
  ball.radius = this.matrixWorld.getMaxScaleOnAxis();
  if (!raycaster.ray.intersectSphere(ball, hit)) return;
  const distance = raycaster.ray.origin.distanceTo(hit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  hits.push({ distance, point: hit.clone(), object: this });
}

const globeTip = { label: 'Earth, right now', sub: 'Drag to look round' };
const homeTip = () => ({
  label: 'Peterborough, UK',
  sub: `${new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/London',
  }).format(Date.now())} there now`,
});

interface Hover {
  on: boolean;
  home: boolean;
  level: number;
  tip: { label: string; sub: string } | null;
}

function showTip(hover: Hover, tip: Hover['tip']) {
  if (tip) worldTip.set(tip);
  else if (hover.tip && worldTip.get() === hover.tip) worldTip.set(null);
  hover.tip = tip;
}

const eye = new Vector3();
const inverse = new Quaternion();

/** Turns the globe to face the camera, with the light where it belongs on it */
function poseGlobe(
  globe: Group,
  uniforms: EarthMaterials['uniforms'],
  drag: GlobeDrag,
  { t, theme, wide, still }: { t: number; theme: WorldTheme; wide: boolean; still: boolean }
) {
  subsolarPoint(Date.now(), sun);
  restingView(sun, view);
  if (!still) {
    // Drifting like something seen from a ship keeping station, and leaning to the pointer
    view.lng += Math.sin(t * 0.09) * 2.2 - worldStore.pointerX * 4;
    view.lat += Math.sin(t * 0.07 + 1) * 1.1 - worldStore.pointerY * 2.5;
  }
  view.lng += drag.lng;
  view.lat = MathUtils.clamp(view.lat + drag.lat, -80, 80);
  faceGlobe(view, wide ? towardsCamera.wide : towardsCamera.narrow, roll, globe.quaternion);
  const lit = uniforms.uSun.value;
  if (theme === 'dark') {
    latLngToVector3(sun.lat, sun.lng, 1, lit).normalize();
    // The rest of the station is lit from the same side
    stationSun.contact!.copy(sunOnGlobe.copy(lit).applyQuaternion(globe.quaternion)).normalize();
  } else {
    lit.copy(daylight).applyQuaternion(inverse.copy(globe.quaternion).invert()).normalize();
    uniforms.uUp.value.set(0, 1, 0).applyQuaternion(inverse);
  }
}

/** Eases the maps in, drifts the clouds, and plays the marker's ripples */
function stepGlobe(
  uniforms: EarthMaterials['uniforms'],
  hover: Hover,
  state: EarthState,
  { ready, t, dt, still }: { ready: boolean; t: number; dt: number; still: boolean }
) {
  const target = ready ? 1 : 0;
  uniforms.uReady.value = still ? target : MathUtils.damp(uniforms.uReady.value, target, 4, dt);
  // A degree and a half a minute, eastwards
  if (!still) uniforms.uDrift.value = (-t * (1.5 / 360 / 60)) % 1;
  const pointed = hover.home ? 1 : 0;
  hover.level = still ? pointed : MathUtils.damp(hover.level, pointed, 8, dt);
  uniforms.uHover.value = hover.level;
  // One slow set of ripples as a message lands, quick ones while it streams in
  const since = state.landedAt < 0 ? Infinity : t - state.landedAt;
  const landing = since >= 0 && since < rippleTime;
  uniforms.uSignal.value = landing || state.recall ? 1 : 0;
  if (landing) uniforms.uPulse.value = 1 - (1 - since / rippleTime) ** 2;
  else uniforms.uPulse.value = state.recall ? (t * 0.9) % 1 : 1;
}

/** Where the camera is for the globe, and how far: it fades out before the fog would hide it */
function watchFrom(
  globe: Group,
  uniforms: EarthMaterials['uniforms'],
  camera: Vector3,
  fog: unknown
) {
  const away = camera.distanceTo(eye.setFromMatrixPosition(globe.matrixWorld));
  uniforms.uFade.value =
    fog instanceof Fog ? 1 - MathUtils.smoothstep(away, fog.far * 0.6, fog.far * 0.94) : 1;
  uniforms.uEye.value.copy(globe.worldToLocal(eye.copy(camera)));
}

export function Earth({
  theme,
  radius,
  position,
  state,
}: {
  theme: WorldTheme;
  radius: number;
  /** In the station's space */
  position: [number, number, number];
  state: { current: EarthState };
}) {
  const globeRef = useRef<Group>(null);
  const [materials] = useState(() => createEarthMaterials(homeDirection));
  const ready = useEarthMaps(materials);
  const drag = useRef(createGlobeDrag());
  const hover = useRef<Hover>({ on: false, home: false, level: 0, tip: null });
  const wide = useWide();
  const invalidate = useThree((s) => s.invalidate);

  useEffect(
    () => () => {
      materials.globe.dispose();
      materials.air.dispose();
      armTouch(false);
    },
    [materials]
  );
  useEffect(() => {
    setUniform(materials.globe, 'uDaylight', theme === 'light' ? 1 : 0);
    invalidate();
  }, [materials, theme, invalidate]);

  useFrame(({ camera, clock, frameloop, scene }, delta) => {
    const globe = globeRef.current;
    if (!globe) return;
    // Hidden with its station: let go of the touch listeners
    const shown = globe.parent?.visible !== false;
    armTouch(shown);
    if (!shown) return;
    const { uniforms } = materials;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 1 / 20);
    const still = frameloop === 'demand';

    if (!still) stepGlobeDrag(drag.current, dt, state.current.recall);
    poseGlobe(globe, uniforms, drag.current, { t, theme, wide, still });
    globe.updateMatrixWorld();
    state.current.home
      .copy(homeDirection)
      .applyQuaternion(globe.quaternion)
      .multiplyScalar(radius)
      .add(globe.position);

    watchFrom(globe, uniforms, camera.position, scene.fog);
    stepGlobe(uniforms, hover.current, state.current, { ready: ready.current, t, dt, still });
  });

  return (
    <group ref={globeRef} position={position} scale={radius}>
      <mesh
        material={materials.globe}
        raycast={raycastGlobe}
        renderOrder={1}
        onPointerDown={(e) => startGlobeDrag(drag.current, e, view.lat, invalidate)}
        onPointerOver={(e) => {
          e.stopPropagation();
          hover.current.on = true;
          setWorldHover(true, 'grab');
        }}
        onPointerMove={(e) => {
          const at = globeRef.current!.worldToLocal(hit.copy(e.point));
          const near = at.distanceTo(homeDirection) < 0.075;
          if (near !== hover.current.home || !hover.current.tip) {
            hover.current.home = near;
            showTip(hover.current, near ? homeTip() : globeTip);
            invalidate();
          }
        }}
        onPointerOut={() => {
          hover.current.on = hover.current.home = false;
          setWorldHover(false);
          showTip(hover.current, null);
          invalidate();
        }}
      >
        <sphereGeometry args={[1, 160, 96]} />
      </mesh>
      <mesh material={materials.air} raycast={() => null} renderOrder={1}>
        <sphereGeometry args={[1, 128, 72]} />
      </mesh>
    </group>
  );
}
