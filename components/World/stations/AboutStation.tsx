'use client';

import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, MathUtils, MeshBasicMaterial } from 'three';

import { Astronaut } from '../astronaut';
import { Model } from '../Model';
import { HabitatRing, NavLights, SolarArray, Spin } from '../parts';
import { StationScope } from '../power';
import { createReaction, stepReaction, trickProgress, useReactionHandlers } from '../reaction';
import { stationInRange, useLite } from '../stationHooks';
import { StationHull } from '../StationHull';
import { heroUrl, stationPositions } from '../stations';
import { Tether } from '../Tether';

import type { NavLight } from '../parts';
import type { WorldTheme } from '../utils';

const driftTip = { label: 'Out for some air', sub: 'Click for a wave' };

const habitatLights: NavLight[] = [
  { position: [-4.3, 0.1, 0], kind: 'white' },
  { position: [4.2, 0.1, 0], kind: 'white', phase: 0.8 },
  { position: [0.6, 5.65, 0], kind: 'red' },
  { position: [0.6, -5.65, 0], kind: 'green' },
  { position: [0, 1.65, 0.8], kind: 'cyan' },
  { position: [0, -1.6, 0.8], kind: 'violet' },
];

/** Seconds they wave for, and to get the hand up and down */
const waveTime = 3.4;
const raise = 0.8;

const invisible = new MeshBasicMaterial();
/** Where the tether clips on: the small of the back, under the pack */
const clip: [number, number, number] = [0, -0.35, -0.75];

/** `/about` — the astronaut on a spacewalk, tethered to the crew habitat */
export function AboutStation({ theme }: { theme: WorldTheme }) {
  const groupRef = useRef<Group>(null);
  const driftRef = useRef<Group>(null);
  const lite = useLite();
  const [astronaut] = useState(() => new Astronaut('HADDEN', false));
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, driftTip, waveTime);

  useFrame(({ camera, clock }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'about')) return;
    const t = clock.elapsedTime;
    const r = reaction.current;
    stepReaction(r, t, Math.min(delta, 0.05));
    const drift = driftRef.current;
    if (!drift) return;
    // Slow, loose turns: nothing to push against
    drift.position.set(
      Math.sin(t * 0.13) * 0.18,
      Math.sin(t * 0.19 + 1) * 0.2,
      Math.cos(t * 0.11) * 0.16
    );
    const wave = trickProgress(r, waveTime) * waveTime;
    const up =
      wave < 0
        ? 0
        : MathUtils.smoothstep(wave, 0, raise) *
          (1 - MathUtils.smoothstep(wave, waveTime - raise, waveTime));
    drift.rotation.set(
      0.16 + Math.sin(t * 0.15) * 0.08 - r.pitch * 0.06,
      -0.52 + Math.sin(t * 0.09) * 0.16 + r.yaw * 0.22 + up * 0.22,
      -0.26 + Math.sin(t * 0.12 + 2) * 0.09
    );
    astronaut.act({
      t,
      from: 'drift',
      to: 'hail',
      blend: up,
      yaw: r.yaw,
      pitch: r.pitch,
      typing: 0,
      waving: up,
      life: 1.4,
    });
  });

  return (
    <StationScope station="about">
      <group ref={groupRef} position={stationPositions.about}>
        {/* The crew habitat, cupola turned towards the visitor */}
        <group position={[-3.4, 3.7, -15]} rotation={[0.2, 0.55, 0.08]}>
          <Spin>
            <StationHull station="about" height={3.2} theme={theme} />
            {/* Its habitat ring, turning about the module for gravity */}
            <Spin speed={0.32}>
              <HabitatRing rotation={[Math.PI / 2, 0, 0]} radius={2.9} tube={0.16} spokes={4} />
            </Spin>
            {/* Wings above and below the module, panels turned to face out */}
            <group position={[0.6, 1.2, 0]} rotation={[0, 0, Math.PI / 2]}>
              <SolarArray rotation={[Math.PI / 2, 0, 0]} length={4.4} width={1.3} panels={3} />
            </group>
            <group position={[0.6, -1.2, 0]} rotation={[0, 0, -Math.PI / 2]}>
              <SolarArray rotation={[-Math.PI / 2, 0, 0]} length={4.4} width={1.3} panels={3} />
            </group>
            <NavLights lights={habitatLights} />
          </Spin>
        </group>

        <Tether start={[-2.6, 2.5, -13.6]} end={driftRef} endAt={clip} />
        <group ref={driftRef}>
          <Model
            url={heroUrl('astronaut', lite)}
            height={4.3}
            facing={0}
            whole
            theme={theme}
            prepare={astronaut.prepare}
          />
          <mesh visible={false} material={invisible} {...handlers}>
            <capsuleGeometry args={[0.95, 2.4, 4, 12]} />
          </mesh>
        </group>
      </group>
    </StationScope>
  );
}
