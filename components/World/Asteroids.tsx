'use client';

import { Suspense, useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';

import { ModelBoundary, useGlb } from './Model';
import { heroUrl, navigableStations, stationPositions } from './routes';
import { seededRandom } from './utils';
import { precompile, uploadTextures, useWarmupTask } from './warmup';

import type { BufferGeometry } from 'three';

/* ------------------------------------------------------------------
   An asteroid field, from one scanned-looking rock (an image-to-3D model
   with its own normal map) drawn at every size, turn and stretch, so no
   two read alike. Most of it is a broad belt below the stations with a
   sparse scatter far out to the sides. A few drift close beside the lanes
   between stations: flights pass them at arm's length, which is what
   makes the speed (and the distances) legible. Each rock tumbles on its
   own axis in the vertex shader; the CPU never touches the instances
   after they are placed.
   ------------------------------------------------------------------ */

const spinChunk = /* glsl */ `
  attribute vec4 aSpin;
  uniform float uTime;
  vec3 spin(vec3 v, vec3 axis, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
  }
`;

const time = { value: 0 };

/** The rock's own material, tumbling. Fogged rocks would turn into dark holes over a bright sky */
function tumbling(source: MeshStandardMaterial) {
  const material = source.clone();
  material.fog = false;
  material.metalness = 0;
  material.envMapIntensity = 0.7;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${spinChunk}\nvoid main() {`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        objectNormal = spin(objectNormal, aSpin.xyz, uTime * aSpin.w);
        #ifdef USE_TANGENT
          objectTangent = spin(objectTangent, aSpin.xyz, uTime * aSpin.w);
        #endif`
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = spin(transformed, aSpin.xyz, uTime * aSpin.w);'
      );
  };
  material.customProgramCacheKey = () => 'asteroid';
  return material;
}

const stationPoints = Object.values(stationPositions).map((p) => new Vector3(...p));
const clearOfStations = (point: Vector3, by: number) =>
  stationPoints.every((station) => station.distanceTo(point) > by);

/** Where each station's page is seen from: in front of it, a little to the left */
const eyes = stationPoints.map((station) => new Vector3(-3.5, 0.3, 11).add(station));
// Most pages take the camera down with them as they are read, the experience page all the way down its tower
for (const [key, foot] of [
  ['home', -9],
  ['about', -17],
  ['skills', -13],
  ['experience', -40],
] as const)
  for (let y = key === 'experience' ? 6 : -4; y > foot; y -= 4)
    eyes.push(new Vector3(-4, y, 12).add(new Vector3(...stationPositions[key])));
const toRock = new Vector3();

/**
 * Whether a rock would hang behind a page's copy: in the left half of a
 * station's view, about eye level. Rocks belong round the edges
 */
function behindCopy(point: Vector3) {
  return eyes.some((eye) => {
    toRock.subVectors(point, eye);
    if (toRock.z > -4) return false;
    const across = Math.atan2(toRock.x, -toRock.z);
    const rise = Math.atan2(toRock.y, Math.hypot(toRock.x, toRock.z));
    return across > -0.56 && across < 0.04 && rise > -0.24 && rise < 0.3;
  });
}

interface Field {
  matrices: Matrix4[];
  spins: number[];
}

function addRock(field: Field, position: Vector3, size: number, random: () => number) {
  const axis = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  const turn = new Quaternion().setFromAxisAngle(axis, random() * 6.28);
  const stretch = new Vector3(
    size * (0.8 + random() * 0.6),
    size * (0.6 + random() * 0.6),
    size * (0.7 + random() * 0.6)
  );
  field.matrices.push(new Matrix4().compose(position, turn, stretch));
  axis.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  field.spins.push(axis.x, axis.y, axis.z, (0.03 + random() * 0.16) / Math.sqrt(size));
}

/** The belt below and the scatter to the sides */
function placeBelt(count: number): Field {
  const random = seededRandom(23);
  const field: Field = { matrices: [], spins: [] };
  const position = new Vector3();
  while (field.matrices.length < count) {
    if (random() < 0.78) {
      position.set(-150 + random() * 330, -96 + random() * 40, -340 + random() * 420);
    } else {
      const side = random() < 0.5 ? -1 : 1;
      position.set(side * (95 + random() * 90), -40 + random() * 80, -320 + random() * 380);
    }
    if (!clearOfStations(position, 26) || behindCopy(position)) continue;
    addRock(field, position, Math.pow(random(), 2.6) * 7 + 0.4, random);
  }
  return field;
}

/** The near ones: beside each lane, in its middle stretch, never on it */
function placeNear(count: number): Field {
  const random = seededRandom(71);
  const field: Field = { matrices: [], spins: [] };
  const from = new Vector3();
  const to = new Vector3();
  const side = new Vector3();
  const position = new Vector3();
  const up = new Vector3(0, 1, 0);
  for (let attempt = 0; field.matrices.length < count && attempt < count * 40; attempt++) {
    const lane = attempt % (navigableStations.length - 1);
    from.fromArray(stationPositions[navigableStations[lane]]);
    to.fromArray(stationPositions[navigableStations[lane + 1]]);
    side.subVectors(to, from).cross(up).normalize();
    const around = random() * Math.PI * 2;
    // Flights arc a few units above the straight line: keep a clear tube round both
    const away = 11 + random() * 9;
    position
      .lerpVectors(from, to, 0.28 + random() * 0.44)
      .addScaledVector(side, Math.cos(around) * away)
      .addScaledVector(up, Math.sin(around) * away * 0.7 - 2);
    if (!clearOfStations(position, 24) || behindCopy(position)) continue;
    addRock(field, position, 0.9 + Math.pow(random(), 2) * 3.4, random);
  }
  return field;
}

function buildRocks(mesh: Mesh, material: MeshStandardMaterial, { matrices, spins }: Field) {
  const geometry = (mesh.geometry as BufferGeometry).clone();
  // The model's own scale and offset, baked in
  geometry.applyMatrix4(mesh.matrixWorld);
  geometry.center();
  geometry.setAttribute('aSpin', new InstancedBufferAttribute(new Float32Array(spins), 4));
  const rocks = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => rocks.setMatrixAt(i, matrix));
  rocks.instanceMatrix.needsUpdate = true;
  // Rocks turn but never travel: one bound for the whole field
  rocks.computeBoundingSphere();
  return rocks;
}

function firstMesh(scene: { traverse: Mesh['traverse']; updateMatrixWorld: () => void }) {
  let found: Mesh | null = null;
  scene.updateMatrixWorld();
  scene.traverse((child) => {
    if (!found && (child as Mesh).isMesh) found = child as Mesh;
  });
  return found as Mesh | null;
}

function Rocks({ count, near, lite }: { count: number; near: number; lite: boolean }) {
  // The far field never fills more than a few pixels; the near rocks get the full model
  const far = useGlb(heroUrl('asteroid', true));
  const close = useGlb(heroUrl('asteroid', lite));
  const { gl, camera, scene } = useThree();
  const track = useWarmupTask();

  const fields = useMemo(() => {
    const build = (gltf: typeof far, field: Field) => {
      const mesh = firstMesh(gltf.scene);
      if (!mesh) return null;
      return buildRocks(mesh, tumbling(mesh.material as MeshStandardMaterial), field);
    };
    return [build(far, placeBelt(count)), build(close, placeNear(near))].filter(
      (rocks) => rocks !== null
    );
  }, [far, close, count, near]);

  useEffect(() => {
    for (const rocks of fields)
      track(precompile(gl, rocks, camera, scene).then(() => uploadTextures(gl, rocks)));
    return () =>
      fields.forEach((rocks) => {
        rocks.geometry.dispose();
        rocks.material.dispose();
      });
  }, [fields, gl, camera, scene, track]);

  useFrame(({ clock }) => {
    time.value = clock.elapsedTime;
  });

  return (
    <group>
      {fields.map((rocks, i) => (
        <primitive key={i} object={rocks} />
      ))}
    </group>
  );
}

/** Scenery: if the model can't load, the world does without */
export function Asteroids({ count, near, lite }: { count: number; near: number; lite: boolean }) {
  return (
    <ModelBoundary fallback={null}>
      <Suspense fallback={null}>
        <Rocks count={count} near={near} lite={lite} />
      </Suspense>
    </ModelBoundary>
  );
}
