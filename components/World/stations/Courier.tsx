'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  Color,
  CubicBezierCurve3,
  CustomBlending,
  DoubleSide,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';

import { Model } from '../Model';
import { createReaction, stepReaction, trickProgress, useReactionHandlers } from '../reaction';
import { heroUrl } from '../routes';
import { useLite } from '../stationHooks';
import { setUniform } from '../utils';
import { worldStore } from '../worldStore';

import type { Mesh, Object3D } from 'three';
import type { WorldTheme } from '../utils';
import type { EarthState } from './Earth';

/* ------------------------------------------------------------------
   The craft that carries a message down to Earth. It keeps station near
   the comms array; when a message has been sent it turns, burns, and
   shrinks away towards Peterborough, then another comes in to wait.
   ------------------------------------------------------------------ */

interface Craft {
  url: (lite: boolean) => string;
  /** The model's height (see Model), which sets its size: about two units long */
  height: number;
  /** Turns the model, as Model hands it over, nose to +Z and top to +Y */
  turn: [number, number, number];
  /** Anything lower than this in the model's own units is left off: its wheels, in orbit */
  floor: number;
  /** Where its engine bells open, with its nose to +Z, and the radius of their mouths */
  nozzles: [number, number, number][];
  bell: number;
}

/** The craft on show: another model needs only its own entry here */
const craft: Craft = {
  url: (lite) => heroUrl('ship', lite),
  height: 0.576,
  turn: [0, -Math.PI / 2, 0],
  floor: -0.092,
  nozzles: [
    [-0.19, 0.118, -0.985],
    [0.19, 0.118, -0.985],
  ],
  bell: 0.112,
};

/** Shadows, and the wheels taken off (triangles wholly under the craft's floor) */
function prepareCraft(model: Object3D) {
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const vertex = new Vector3();
  model.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    if (mesh.material instanceof MeshStandardMaterial) {
      // White tiles, not bare metal, and whiter than the painted grime and baked shadow leave them
      mesh.material.metalness = 0.25;
      mesh.material.color.setScalar(1.05);
    }
    const { geometry } = mesh;
    if (!geometry.index || geometry.userData.trimmed) return;
    geometry.userData.trimmed = true;
    const position = geometry.getAttribute('position');
    const place = toModel.clone().multiply(mesh.matrixWorld);
    const low = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i++)
      low[i] = vertex.fromBufferAttribute(position, i).applyMatrix4(place).y < craft.floor ? 1 : 0;
    const from = geometry.index.array;
    const kept: number[] = [];
    for (let i = 0; i < from.length; i += 3)
      if (!(low[from[i]] && low[from[i + 1]] && low[from[i + 2]]))
        kept.push(from[i], from[i + 1], from[i + 2]);
    geometry.setIndex(kept);
  });
}

const departure = {
  /** Seconds to come about before the engines light, the burn from then, and the whole trip */
  about: 1.1,
  burn: 3,
  total: 5.4,
};
/** Seconds the next one takes to come in, and the wait before it does */
const arrival = { wait: 0.7, time: 2.4 };
/** Seconds a click's test burn takes */
const testTime = 1.1;

const tip = { label: 'Courier', sub: 'Send a message and it takes it down' };

const plumeVertex = /* glsl */ `
  uniform float uBurn;
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    vUv = uv;
    // Opens out as it leaves the bell: there is no air to hold it in
    float along = 1.0 - uv.y;
    vec3 p = position;
    p.xy *= mix(1.0, 2.7, along * (0.6 + 0.4 * along));
    p.z *= mix(0.25, 1.0, uBurn);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * vec3(normal.xy, 0.0));
    vEdge = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const plumeFragment = /* glsl */ `
  uniform float uBurn, uTime, uLight;
  uniform vec3 uHot, uCool;
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    float along = clamp(1.0 - vUv.y, 0.0, 1.0);
    float fade = 1.0 - along;
    // A white-hot throat, a couple of faint shock diamonds, then almost nothing
    float knots = 0.5 + 0.5 * cos(along * 34.0 - 0.6);
    float body = fade * fade * fade * (0.5 + 0.5 * knots * fade);
    float throat = smoothstep(0.14, 0.0, along);
    float soft = clamp(vEdge, 0.0, 1.0);
    soft *= soft;
    float flicker = 0.93 + 0.07 * sin(uTime * 71.0) * sin(uTime * 29.0);
    float strength = (body * 0.5 + throat * 1.1) * soft * uBurn * flicker;
    vec3 col = mix(uCool, uHot, clamp(throat + fade * 0.35, 0.0, 1.0)) * strength * mix(1.5, 1.1, uLight);
    gl_FragColor = vec4(col, strength * mix(0.0, 0.8, uLight));
  }
`;

const createPlume = () =>
  new ShaderMaterial({
    uniforms: {
      uBurn: { value: 0 },
      uTime: { value: 0 },
      uLight: { value: 0 },
      uHot: { value: new Color('#fff6ea') },
      uCool: { value: new Color('#7fa8ff') },
    },
    vertexShader: plumeVertex,
    fragmentShader: plumeFragment,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });

const path = new CubicBezierCurve3();
const ahead = new Vector3();
const nose = new Vector3();
const point = new Vector3();
const origin = new Vector3();
const up = new Vector3(0, 1, 0);
const top = new Vector3();
const look = new Matrix4();
const heading = new Quaternion();
const parked = new Quaternion();
const drift = new Quaternion();
const driftAxis = new Vector3(0.4, 0.2, 1).normalize();

/** The way the nose (+Z) points for a direction of travel */
function pointAlong(direction: Vector3, top: Vector3, out: Quaternion) {
  return out.setFromRotationMatrix(look.lookAt(direction, origin, top));
}

export interface Berth {
  /** Where it waits, in the station's space, and which way its nose points */
  at: [number, number, number];
  facing: [number, number, number];
  /** Which way its top faces: rolled towards the camera, so its back is seen, not just its side */
  top: [number, number, number];
  /** How big it is there */
  scale: number;
}

interface Trip {
  /** worldStore.launchAt of the trip being flown, and whether it has landed */
  for: number;
  landed: boolean;
}

/**
 * Flies the craft for this frame and returns how hard its engines burn,
 * 0..1. The far end of a trip is over Peterborough, shrunk to nothing: the
 * globe is close, but it stands for something twelve thousand kilometres wide
 */
function fly(
  group: Group,
  berth: Berth,
  trip: Trip,
  earth: EarthState,
  test: number,
  t: number
): number {
  nose.fromArray(berth.facing).normalize();
  pointAlong(nose, top.fromArray(berth.top), parked);
  // Keeping station: never quite still
  parked.premultiply(drift.setFromAxisAngle(driftAxis, Math.sin(t * 0.31) * 0.035));
  const since = worldStore.launchAt < 0 ? Infinity : t - worldStore.launchAt;
  group.visible = true;

  if (since < departure.total) {
    if (trip.for !== worldStore.launchAt) {
      trip.for = worldStore.launchAt;
      trip.landed = false;
    }
    path.v0.fromArray(berth.at);
    path.v3.copy(earth.home);
    path.v1.copy(path.v0).addScaledVector(nose, 0.9);
    path.v1.y += 0.25;
    path.v2.copy(path.v3).lerp(path.v0, 0.35);
    path.v2.y += 0.45;
    path.v2.z += 0.8;
    const s = MathUtils.clamp(
      (since - departure.about * 0.7) / (departure.total - departure.about * 0.7),
      0,
      1
    );
    // Pulling away slowly, then gone
    const along = s * s * (1.6 - 0.6 * s);
    path.getPoint(along, group.position);
    path.getTangent(Math.max(along, 0.02), ahead);
    pointAlong(ahead, up, heading);
    const turned = MathUtils.smootherstep(since, 0, departure.about * 1.25);
    group.quaternion.slerpQuaternions(parked, heading, turned);
    group.scale.setScalar(berth.scale * Math.max(0.012, (1 - along) ** 1.35));
    const lit = MathUtils.smoothstep(since, departure.about, departure.about + 0.18);
    const cut = 1 - MathUtils.smoothstep(since, departure.about + departure.burn, departure.total);
    if (since > departure.about) {
      const kick = 1 - (since - departure.about) / 1.4;
      worldStore.shake = Math.max(worldStore.shake, 0.34 * Math.max(kick, 0) ** 2);
    }
    return lit * cut;
  }

  if (trip.for === worldStore.launchAt && !trip.landed && since < departure.total + 1) {
    trip.landed = true;
    earth.landedAt = t;
  }
  point.fromArray(berth.at);
  group.quaternion.copy(parked);
  group.scale.setScalar(berth.scale);
  const back = since - departure.total - arrival.wait;
  if (back < 0) {
    group.visible = false;
    return 0;
  }
  if (back < arrival.time) {
    // The next one coasts in from behind the camera's right shoulder, slowing as it comes
    const left = (1 - back / arrival.time) ** 3;
    group.position.copy(point).addScaledVector(nose, -9 * left);
    return 0;
  }
  group.position.copy(point);
  group.position.y += Math.sin(t * 0.42) * 0.035;
  // A test burn nudges it forward on its station
  const burn = test >= 0 ? Math.sin(test * Math.PI) : 0;
  group.position.addScaledVector(nose, burn * 0.16);
  return burn * 0.75;
}

export function Courier({
  theme,
  berth,
  earth,
}: {
  theme: WorldTheme;
  berth: Berth;
  earth: { current: EarthState };
}) {
  const groupRef = useRef<Group>(null);
  const trip = useRef<Trip>({ for: -1, landed: true });
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, tip, testTime);
  const lite = useLite();
  const [plume] = useState(createPlume);
  const url = useMemo(() => craft.url(lite), [lite]);

  useEffect(() => () => plume.dispose(), [plume]);
  useEffect(() => setUniform(plume, 'uLight', theme === 'light' ? 1 : 0), [plume, theme]);

  useFrame(({ clock }, delta) => {
    const group = groupRef.current;
    if (!group || group.parent?.visible === false) return;
    const t = clock.elapsedTime;
    stepReaction(reaction.current, t, Math.min(delta, 1 / 20));
    const test = trickProgress(reaction.current, testTime);
    const burn = fly(group, berth, trip.current, earth.current, test, t);
    setUniform(plume, 'uBurn', burn);
    setUniform(plume, 'uTime', t);
  });

  return (
    <group ref={groupRef} position={berth.at} scale={berth.scale}>
      <group {...handlers} rotation={craft.turn}>
        <Model
          url={url}
          height={craft.height}
          theme={theme}
          // The Earth shines on it too, more softly than the sun
          envIntensity={1.7}
          placeholder={false}
          prepare={prepareCraft}
        />
      </group>
      {craft.nozzles.map((nozzle, i) => (
        <mesh key={i} position={nozzle} material={plume} raycast={() => null} renderOrder={2}>
          <PlumeGeometry bell={craft.bell} />
        </mesh>
      ))}
    </group>
  );
}

/** An open cone running back from the bell (uv.y is 1 at the bell) */
function PlumeGeometry({ bell }: { bell: number }) {
  const length = bell * 9;
  return (
    <cylinderGeometry
      args={[bell * 0.82, bell * 0.82, length, 24, 20, true]}
      onUpdate={(geometry) => {
        if (geometry.userData.laid) return;
        geometry.userData.laid = true;
        geometry.rotateX(Math.PI / 2);
        geometry.translate(0, 0, -length / 2);
      }}
    />
  );
}
