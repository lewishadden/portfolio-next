'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';

import type { RefObject } from 'react';
import type { Object3D } from 'three';

/* ------------------------------------------------------------------
   A safety tether: a woven line drifting between a fixed point and
   something that moves. Weightless, so it doesn't sag; it wanders in
   slow loops that tighten as the ends pull apart.
   ------------------------------------------------------------------ */

const rings = 72;
const sides = 6;
const thickness = 0.022;

function buildLine() {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array((rings + 1) * sides * 3), 3)
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array((rings + 1) * sides * 3), 3)
  );
  const index: number[] = [];
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  geometry.setIndex(index);
  return geometry;
}

let webbing: MeshStandardMaterial | null = null;
const webbingMaterial = () =>
  (webbing ??= new MeshStandardMaterial({ color: '#8d8574', roughness: 0.95, metalness: 0 }));

const from = new Vector3();
const to = new Vector3();
const point = new Vector3();
const previous = new Vector3();
const along = new Vector3();
const across = new Vector3();
const lift = new Vector3();
const up = new Vector3(0, 1, 0);

/** The line's middle wanders; its ends are where they are tied */
function pointAt(s: number, t: number, slack: number, out: Vector3) {
  const free = Math.sin(s * Math.PI);
  out.lerpVectors(from, to, s);
  out.x += Math.sin(s * 5.2 + t * 0.21) * slack * free;
  out.y += (Math.sin(s * 4.1 + 1.3 + t * 0.17) * 0.8 - 0.25) * slack * free;
  out.z += Math.cos(s * 6.3 + t * 0.19) * slack * free;
  return out;
}

function drawLine(geometry: BufferGeometry, t: number) {
  const positions = geometry.getAttribute('position') as BufferAttribute;
  const normals = geometry.getAttribute('normal') as BufferAttribute;
  const slack = Math.max(0.35, 1.5 - from.distanceTo(to) * 0.06);
  pointAt(0, t, slack, previous);
  for (let i = 0; i <= rings; i++) {
    pointAt(i / rings, t, slack, point);
    if (i > 0) along.subVectors(point, previous).normalize();
    else along.subVectors(pointAt(0.01, t, slack, across), point).normalize();
    across.crossVectors(along, up).normalize();
    lift.crossVectors(across, along);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const at = i * sides + j;
      const nx = across.x * c + lift.x * s;
      const ny = across.y * c + lift.y * s;
      const nz = across.z * c + lift.z * s;
      normals.setXYZ(at, nx, ny, nz);
      positions.setXYZ(
        at,
        point.x + nx * thickness,
        point.y + ny * thickness,
        point.z + nz * thickness
      );
    }
    previous.copy(point);
  }
  positions.needsUpdate = true;
  normals.needsUpdate = true;
}

/** Ties `end` (at `endAt`, in its own space) to `start`, both under this component's parent */
export function Tether({
  start,
  end,
  endAt,
}: {
  start: [number, number, number];
  end: RefObject<Object3D | null>;
  endAt: [number, number, number];
}) {
  const meshRef = useRef<Mesh>(null);
  const geometry = useMemo(() => buildLine(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh || !end.current) return;
    from.fromArray(start);
    to.fromArray(endAt).applyEuler(end.current.rotation).add(end.current.position);
    drawLine(geometry, clock.elapsedTime);
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={webbingMaterial()}
      castShadow
      frustumCulled={false}
    />
  );
}
