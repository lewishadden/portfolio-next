'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Group,
  ImageBitmapLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three';

import { sunDirection } from '../sky';
import { solidBodies, useLite } from '../stationHooks';
import { baseFov, isWideViewport, stationCamera } from '../stations';
import { queueUpload, useWarmupTask } from '../warmup';
import { worldMode } from '../worldMode';
import { worldStore } from '../worldStore';
import {
  createGiantMaterials,
  disposeGiant,
  lens,
  ringInner,
  ringOuter,
  themeGiant,
} from './giantMaterials';

import type { ReactNode, RefObject } from 'react';
import type { Camera, WebGLRenderer } from 'three';
import type { WorldTheme } from '../utils';
import type { GiantMaterials } from './giantMaterials';

const cloudsUrl = (lite: boolean) => `/static/giant/${lite ? 'sd' : 'hd'}/clouds.avif`;

const loader = new ImageBitmapLoader().setOptions({
  imageOrientation: 'flipY',
  premultiplyAlpha: 'none',
  colorSpaceConversion: 'none',
});

async function loadClouds(gl: WebGLRenderer, lite: boolean) {
  const map = new Texture(await loader.loadAsync(cloudsUrl(lite)));
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = Math.min(lite ? 4 : 8, gl.capabilities.getMaxAnisotropy());
  map.needsUpdate = true;
  await queueUpload(gl, map);
  return map;
}

/**
 * Where the list's right edge is on wide layouts, 0..1 across the frame.
 * Keep in step with .page and .skills__body
 */
export function listEdge(width: number) {
  const gutter = MathUtils.clamp(width * 0.04, 20, 40);
  const left = Math.max(0, (width - 1240) / 2) + gutter;
  return (left + Math.min(752, width * 0.58)) / width;
}

/**
 * How far into the list the page has scrolled, 0 beside the heading and 1
 * once it is up. Stacked layouts run the heading itself over the giant, so
 * there it counts from the first touch
 */
export function readingShare(wide: boolean) {
  if (worldMode.get().mode !== 'page') return 0;
  return wide
    ? MathUtils.smoothstep(worldStore.screens, 0.12, 0.7)
    : MathUtils.smoothstep(worldStore.screens, 0.02, 0.2);
}

/**
 * Where it hangs, as the page's camera first sees it. `x`, `y` and `radius`
 * are in half-heights of the frame from its centre; `beyond` is how far
 * behind the station it is; `towards` tips its axis to the camera (radians),
 * opening the rings.
 */
function framing(width: number, height: number) {
  if (isWideViewport(width, height)) {
    // Its limb starts clear of the copy whatever the window's shape, and it
    // runs off the right and the bottom of the frame
    const radius = 0.86;
    // In a short window the heading reaches further down: hang lower, or the
    // ring's far edge runs behind its links
    const drop = MathUtils.clamp((900 - height) / 1700, 0, 0.12);
    return {
      x: 0.1 * (width / height) + radius,
      y: -0.55 - drop,
      radius,
      beyond: 17.5,
      towards: 0.11,
    };
  }
  // Seen from below, up in the stage slot: tipped further to show the rings' top
  return { x: 0.12, y: 0.46, radius: 0.27, beyond: 17.5, towards: 0.38 };
}

/** Leans its axis over, away from the sun: its light rakes the rings */
const roll = -0.12;

const eye = new Vector3();
const look = new Vector3();
const forward = new Vector3();
const right = new Vector3();
const up = new Vector3();
const turned = new Quaternion();
const tanHalfFov = Math.tan(MathUtils.degToRad(baseFov) / 2);

function place(group: Group, materials: GiantMaterials, width: number, height: number) {
  stationCamera('skills', 0, 0, width, height, eye, look);
  const { x, y, radius, beyond, towards } = framing(width, height);
  const distance = eye.distanceTo(look) + beyond;
  forward.subVectors(look, eye).normalize();
  right.crossVectors(forward, up.set(0, 1, 0)).normalize();
  up.crossVectors(right, forward);
  const unit = tanHalfFov * distance;
  group.position
    .copy(eye)
    .addScaledVector(forward, distance)
    .addScaledVector(right, x * unit)
    .addScaledVector(up, y * unit);
  group.scale.setScalar(radius * unit);
  group.rotation.set(towards, 0, roll, 'ZXY');
  materials.planet.uniforms.uSun.value
    .copy(sunDirection)
    .applyQuaternion(turned.setFromEuler(group.rotation).invert());
}

/** How far off it can be seen: from all over in free roam, or on the way here; else only nearby */
const sight = { far: 210, near: 70 };
const centre = new Vector3();

/**
 * The page's side of the frame on wide layouts: the giant's rings darken
 * into it, a little beside the heading and nearly all the way once the list is up
 */
function setLens(gl: WebGLRenderer, wide: boolean, width: number) {
  gl.getDrawingBufferSize(lens.uFrame.value);
  const reading = readingShare(wide);
  const edge = listEdge(width);
  if (wide) {
    lens.uFilter.value.set(
      MathUtils.lerp(0.08, edge - 0.01, reading),
      MathUtils.lerp(0.44, edge + 0.2, reading),
      MathUtils.lerp(0.45, 0.97, reading)
    );
  }
  // Stacked layouts run the list over it: all of it dims
  else lens.uFilter.value.set(2, 3, 0.82 * reading);
}

function follow(
  group: Group,
  materials: GiantMaterials,
  camera: Camera,
  active: boolean,
  t: number
) {
  const { uEye, uFade, uTime } = materials.planet.uniforms;
  group.getWorldPosition(centre);
  const range = active || worldMode.get().mode === 'explore' ? sight.far : sight.near;
  const fade = 1 - MathUtils.smoothstep(camera.position.distanceTo(centre), range * 0.6, range);
  uFade.value = fade;
  group.visible = fade > 0.002;
  uTime.value = t;
  group.worldToLocal(uEye.value.copy(camera.position));
}

export interface Giant {
  group: Group;
  materials: GiantMaterials;
}

/**
 * The gas giant the research outpost studies: far larger and further off
 * than the station, so it hardly moves as the camera drifts. Its children
 * ride with it, in planet radii with the rings flat in y = 0.
 */
export function GasGiant({
  theme,
  active,
  giantRef,
  children,
}: {
  theme: WorldTheme;
  /** The page's station is this one, so the camera is here or on its way */
  active: boolean;
  giantRef?: RefObject<Giant | null>;
  children?: ReactNode;
}) {
  const groupRef = useRef<Group>(null);
  const lite = useLite();
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const still = useThree((s) => s.frameloop === 'demand');
  const track = useWarmupTask();
  const materials = useMemo(() => createGiantMaterials(lite), [lite]);
  useEffect(() => () => disposeGiant(materials), [materials]);

  const sphere = useMemo(() => new SphereGeometry(1, lite ? 96 : 192, lite ? 64 : 128), [lite]);
  useEffect(() => () => sphere.dispose(), [sphere]);
  const ringGeometry = useMemo(
    () => new RingGeometry(ringInner, ringOuter * 1.004, 360, 1).rotateX(-Math.PI / 2),
    []
  );
  useEffect(() => () => ringGeometry.dispose(), [ringGeometry]);

  useLayoutEffect(() => {
    themeGiant(materials, theme);
    invalidate();
  }, [materials, theme, invalidate]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    place(group, materials, size.width, size.height);
    if (giantRef) giantRef.current = { group, materials };
    invalidate();
    group.updateWorldMatrix(true, false);
    const body = new Sphere(group.getWorldPosition(new Vector3()), group.scale.x * 1.06);
    solidBodies.add(body);
    return () => {
      solidBodies.delete(body);
    };
  }, [materials, size.width, size.height, giantRef, invalidate]);

  useEffect(() => {
    let map: Texture | null = null;
    let gone = false;
    track(
      loadClouds(gl, lite).then((loaded) => {
        map = loaded;
        if (gone) release(map);
        else wear(materials, map);
        invalidate();
      })
    );
    return () => {
      gone = true;
      if (map) {
        wear(materials, materials.bands);
        release(map);
      }
    };
  }, [gl, lite, materials, track, invalidate]);

  useFrame(({ camera, clock }) => {
    if (!groupRef.current) return;
    follow(groupRef.current, materials, camera, active, still ? 0 : clock.elapsedTime);
    setLens(gl, isWideViewport(size.width, size.height), size.width);
  });

  return (
    <group ref={groupRef}>
      <mesh geometry={sphere} material={materials.mask} renderOrder={-9} />
      <mesh geometry={sphere} material={materials.planet} renderOrder={-2} />
      <mesh geometry={ringGeometry} material={materials.rings} renderOrder={1} />
      {children}
    </group>
  );
}

function wear(materials: GiantMaterials, map: Texture) {
  materials.planet.uniforms.uMap.value = map;
}

function release(map: Texture) {
  map.dispose();
  (map.image as ImageBitmap | null)?.close?.();
}
