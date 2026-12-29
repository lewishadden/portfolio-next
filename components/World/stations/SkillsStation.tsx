'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group } from 'three';

import { NavLights, SolarArray, Spin } from '../parts';
import { StationScope } from '../power';
import { stationInRange, useWide } from '../stationHooks';
import { stationPositions } from '../stations';
import { StationHull } from '../StationHull';
import { GasGiant } from './GasGiant';
import { SkillDiscs } from './SkillDiscs';

import type { NavLight } from '../parts';
import type { WorldTheme } from '../utils';
import type { Giant } from './GasGiant';

const outpostLights: NavLight[] = [
  { position: [0, 1.05, 0], kind: 'white' },
  { position: [-0.9, 0, 0], kind: 'red' },
  { position: [0.9, 0, 0], kind: 'green' },
];

/** The outpost's place off the giant's lit side, and how far it drifts about it */
const outpost = { wide: [-1.55, 1.5, 0], narrow: [-1.6, 1.5, 1] } as const;

function drift(craft: Group, home: readonly [number, number, number], t: number) {
  craft.position.set(
    home[0] + Math.sin(t * 0.06) * 0.35,
    home[1] + Math.sin(t * 0.083 + 1) * 0.12,
    home[2] + Math.cos(t * 0.06) * 0.5
  );
}

/**
 * `/skills`: a small research outpost over a ringed gas giant, with the
 * toolkit riding the gaps in its rings
 */
export function SkillsStation({
  theme,
  skills,
  categories,
  active,
}: {
  theme: WorldTheme;
  skills: { name: string; icon: string; category: string }[];
  categories: string[];
  /** The camera is at this station, or on its way */
  active: boolean;
}) {
  const nearRef = useRef<Group>(null);
  const outpostRef = useRef<Group>(null);
  const giantRef = useRef<Giant | null>(null);
  const still = useThree((s) => s.frameloop === 'demand');
  const wide = useWide();

  useFrame(({ camera, clock }) => {
    if (!stationInRange(nearRef.current, camera, 'skills') || !outpostRef.current) return;
    drift(outpostRef.current, wide ? outpost.wide : outpost.narrow, still ? 0 : clock.elapsedTime);
  });

  return (
    <StationScope station="skills">
      <group position={stationPositions.skills}>
        <group ref={nearRef}>
          {/* Turned half to the sun, half to us, so its wings are lit and show their faces */}
          <group ref={outpostRef} rotation={[0.14, -0.75, -0.1]}>
            <Spin speed={0.05} sweep={0.25} phase={0.7}>
              <StationHull station="skills" height={1.15} theme={theme} />
              <group scale={0.62}>
                <SolarArray
                  position={[0.35, 0, -0.1]}
                  rotation={[1.05, 0, 0]}
                  length={2}
                  width={0.6}
                  panels={2}
                />
                <SolarArray
                  position={[-0.35, 0, -0.1]}
                  rotation={[1.05, 0, Math.PI]}
                  length={2}
                  width={0.6}
                  panels={2}
                />
                <NavLights lights={outpostLights} size={0.035} />
              </group>
            </Spin>
          </group>
        </group>

        <GasGiant theme={theme} active={active} giantRef={giantRef}>
          <SkillDiscs theme={theme} skills={skills} categories={categories} giantRef={giantRef} />
        </GasGiant>
      </group>
    </StationScope>
  );
}
