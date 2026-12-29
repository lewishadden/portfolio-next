'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferAttribute,
  Color,
  CustomBlending,
  Group,
  MathUtils,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Points,
  QuadraticBezierCurve3,
  ShaderMaterial,
  Vector3,
} from 'three';

import { NavLights, Spin } from '../parts';
import { StationScope } from '../power';
import { stationInRange, useWide } from '../stationHooks';
import { StationHull } from '../StationHull';
import { stationPositions } from '../stations';
import { setUniform } from '../utils';
import { worldStore } from '../worldStore';

import { Courier } from './Courier';
import { Earth, createEarthState } from './Earth';

import type { NavLight } from '../parts';
import type { WorldTheme } from '../utils';
import type { Berth } from './Courier';

/**
 * How the scene is laid out in front of the camera (station space). The
 * globe is far bigger than the craft and stands behind them, so the array
 * and the courier read as near, and it as a world
 */
interface Layout {
  earth: { position: [number, number, number]; radius: number };
  array: { position: [number, number, number]; height: number };
  /** The point on the array, relative to it, that a transmission leaves from */
  dish: [number, number, number];
  berth: Berth;
}

const layouts: Record<'wide' | 'narrow', Layout> = {
  wide: {
    earth: { position: [1.42, 0.95, -2], radius: 2.95 },
    array: { position: [1.72, -1.55, 3], height: 1.75 },
    dish: [-0.3, 0.75, 0.1],
    berth: {
      at: [1.42, 1.6, 3.2],
      facing: [-0.66, 0.5, 0.12],
      top: [-0.42, -0.1, 0.9],
      scale: 0.84,
    },
  },
  narrow: {
    earth: { position: [0, 0.8, -2], radius: 2.75 },
    array: { position: [1.5, -1, 2], height: 1.4 },
    dish: [-0.25, 0.65, 0.1],
    berth: { at: [1.5, 2.35, 2], facing: [-0.66, 0.5, 0.12], top: [-0.42, -0.1, 0.9], scale: 0.9 },
  },
};

/** Relative to the array, which sweeps about its base */
const arrayLights: NavLight[] = [
  { position: [-0.66, -0.45, 0], kind: 'red' },
  { position: [0.66, -0.45, 0], kind: 'green' },
  { position: [0, -0.5, 0.66], kind: 'white' },
];

/* ------------------------------------------------------------------
   The transmission: while a message sends, points of light stream from
   the dish, over the edge of the world and down to Peterborough
   ------------------------------------------------------------------ */

const packetCount = 34;
/** Seconds the stream shows at least, so a fast send is still seen */
const transmitHold = 1.8;
const packetFrom = new Vector3();
const packetTo = new Vector3();
const packetBend = new Vector3();
const packetPoint = new Vector3();
const packetCurve = new QuadraticBezierCurve3(packetFrom, packetBend, packetTo);

const packetVertex = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aAlong;
  varying float vAlong;
  void main() {
    vAlong = aAlong;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = mix(5.0, 2.2, aAlong) * uPixelRatio * (10.0 / -mv.z);
  }
`;

const packetFragment = /* glsl */ `
  uniform vec3 uFrom, uTo;
  uniform float uActive, uLight;
  varying float vAlong;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float point = exp(-d * d * 7.0) * smoothstep(1.0, 0.7, d);
    float ends = smoothstep(0.0, 0.08, vAlong) * smoothstep(1.0, 0.96, vAlong);
    float alpha = point * ends * uActive;
    gl_FragColor = vec4(mix(uFrom, uTo, vAlong) * alpha * mix(1.25, 1.0, uLight), alpha * uLight);
  }
`;

const packetColours: Record<WorldTheme, [string, string]> = {
  dark: ['#dbeaff', '#ffd9a6'],
  light: ['#31506e', '#b4481c'],
};

const createPackets = () =>
  new ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1 },
      uActive: { value: 0 },
      uFrom: { value: new Color() },
      uTo: { value: new Color() },
      uLight: { value: 0 },
    },
    vertexShader: packetVertex,
    fragmentShader: packetFragment,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });

/** Lays the packets out along an arc from the dish to Peterborough, wherever the globe has turned it */
function streamPackets(points: Points, { array, dish, earth }: Layout, home: Vector3, t: number) {
  packetFrom.fromArray(array.position).add(packetPoint.fromArray(dish));
  packetTo.copy(home);
  // Up over the globe, so the arc never cuts through it
  packetPoint.fromArray(earth.position);
  packetBend
    .addVectors(packetFrom, packetTo)
    .multiplyScalar(0.5)
    .sub(packetPoint)
    .setLength(earth.radius * 1.75)
    .add(packetPoint);
  const position = points.geometry.getAttribute('position') as BufferAttribute;
  const along = points.geometry.getAttribute('aAlong') as BufferAttribute;
  for (let i = 0; i < packetCount; i++) {
    const u = (t * 0.7 + i / packetCount) % 1;
    packetCurve.getPoint(u, packetPoint);
    position.setXYZ(i, packetPoint.x, packetPoint.y, packetPoint.z);
    along.setX(i, u);
  }
  position.needsUpdate = true;
  along.needsUpdate = true;
}

/**
 * `/contact`: the Earth as it is right now, a comms array that streams a
 * message down to it while it sends, and a courier that follows it once it
 * has gone
 */
export function ContactStation({ theme }: { theme: WorldTheme }) {
  const groupRef = useRef<Group>(null);
  const packetsRef = useRef<Points>(null);
  const earth = useRef(createEarthState());
  const transmit = useRef({ since: -Infinity, was: false, level: 0 });
  const wide = useWide();
  const layout = layouts[wide ? 'wide' : 'narrow'];
  const packets = useMemo(() => createPackets(), []);
  const buffers = useMemo(
    () => ({
      positions: new Float32Array(packetCount * 3),
      along: new Float32Array(packetCount),
    }),
    []
  );

  useEffect(() => () => packets.dispose(), [packets]);
  useEffect(() => {
    setUniform(packets, 'uFrom', packetColours[theme][0]);
    setUniform(packets, 'uTo', packetColours[theme][1]);
    setUniform(packets, 'uLight', theme === 'light' ? 1 : 0);
  }, [packets, theme]);

  useFrame(({ camera, clock, viewport }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'contact')) return;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 1 / 20);
    const sending = transmit.current;
    if (worldStore.transmitting && !sending.was) sending.since = t;
    sending.was = worldStore.transmitting;
    const active = worldStore.transmitting || t - sending.since < transmitHold;
    sending.level = MathUtils.damp(sending.level, active ? 1 : 0, active ? 6 : 3, dt);
    // The globe turns back to Britain for the message, and stays for the courier
    const flying = worldStore.launchAt >= 0 && t - worldStore.launchAt < 7;
    earth.current.recall = active || flying;
    setUniform(packets, 'uActive', sending.level);
    setUniform(packets, 'uPixelRatio', viewport.dpr);
    const points = packetsRef.current;
    if (!points) return;
    points.visible = sending.level > 0.01;
    if (points.visible) streamPackets(points, layout, earth.current.home, t);
  });

  return (
    <StationScope station="contact">
      <group ref={groupRef} position={stationPositions.contact}>
        <Earth
          theme={theme}
          state={earth}
          radius={layout.earth.radius}
          position={layout.earth.position}
        />

        {/* It sweeps a little either side, as if tracking the signal */}
        <Spin position={layout.array.position} sweep={0.3} speed={0.09}>
          <group rotation={[0.08, -2.3, 0.05]}>
            <StationHull station="contact" height={layout.array.height} theme={theme} />
          </group>
          <NavLights lights={arrayLights} size={0.03} />
        </Spin>

        <points
          ref={packetsRef}
          material={packets}
          visible={false}
          frustumCulled={false}
          renderOrder={3}
        >
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[buffers.positions, 3]} />
            <bufferAttribute attach="attributes-aAlong" args={[buffers.along, 1]} />
          </bufferGeometry>
        </points>

        <Courier theme={theme} berth={layout.berth} earth={earth} />
      </group>
    </StationScope>
  );
}
