'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';

import { Model } from '../Model';
import { HabitatRing, NavLights, SolarArray, Spin } from '../parts';
import { StationScope } from '../power';
import {
  createReaction,
  easeInOut,
  stepReaction,
  trickProgress,
  useReactionHandlers,
} from '../reaction';
import { stationInRange } from '../stationHooks';
import { StationHull } from '../StationHull';
import { stationModels, stationPositions } from '../stations';

import type { NavLight } from '../parts';
import type { WorldTheme } from '../utils';

const helmetTip = { label: 'Helmet cam online', sub: 'Click to spin it' };

const habitatLights: NavLight[] = [
  { position: [-4.3, 0.1, 0], kind: 'white' },
  { position: [4.2, 0.1, 0], kind: 'white', phase: 0.8 },
  { position: [0.6, 5.65, 0], kind: 'red' },
  { position: [0.6, -5.65, 0], kind: 'green' },
  { position: [0, 1.65, 0.8], kind: 'cyan' },
  { position: [0, -1.6, 0.8], kind: 'violet' },
];

/** Seconds the helmet's spin takes */
const spinTime = 1.3;

/** `/about` — a helmet adrift outside the crew habitat */
export function AboutStation({ theme }: { theme: WorldTheme }) {
  const groupRef = useRef<Group>(null);
  const helmetRef = useRef<Group>(null);
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, helmetTip, spinTime);

  useFrame(({ camera, clock }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'about')) return;
    const t = clock.elapsedTime;
    const r = reaction.current;
    stepReaction(r, t, Math.min(delta, 0.05));
    const helmet = helmetRef.current;
    if (helmet) {
      // The visor follows the pointer, turns to face you on hover, spins on click
      const spin = trickProgress(r, spinTime);
      helmet.position.y = 0.35 + Math.sin(t * 0.8) * 0.14 + r.amount * 0.1;
      helmet.rotation.y =
        (0.15 + Math.sin(t * 0.3) * 0.3) * (1 - r.amount * 0.8) +
        r.yaw * 0.75 +
        (spin >= 0 ? easeInOut(spin) * Math.PI * 2 : 0);
      helmet.rotation.x = -r.pitch * 0.35;
      helmet.scale.setScalar(1 + r.amount * 0.06);
    }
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

        <group ref={helmetRef} {...handlers}>
          <Model url={stationModels.about!} height={2.8} theme={theme} />
        </group>
      </group>
    </StationScope>
  );
}
