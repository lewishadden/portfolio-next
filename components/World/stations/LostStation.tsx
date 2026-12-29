'use client';

import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, MeshBasicMaterial } from 'three';

import { Astronaut } from '../astronaut';
import { Model } from '../Model';
import { NavLights } from '../parts';
import { StationScope } from '../power';
import {
  createReaction,
  easeInOut,
  stepReaction,
  trickProgress,
  useReactionHandlers,
} from '../reaction';
import { StationHull } from '../StationHull';
import { stationInRange, useLite } from '../stationHooks';
import { heroUrl, stationPositions } from '../stations';

import type { WorldTheme } from '../utils';

const invisible = new MeshBasicMaterial();

const lostTip = { label: 'Lost in space', sub: 'Click to give them a nudge' };
/** Seconds the astronaut flails after a nudge */
const flailTime = 1.6;

/** 404 — the astronaut has drifted off the map */
export function LostStation({ theme }: { theme: WorldTheme }) {
  const groupRef = useRef<Group>(null);
  const driftRef = useRef<Group>(null);
  const wreckRef = useRef<Group>(null);
  const lite = useLite();
  const [astronaut] = useState(() => new Astronaut('HADDEN', false));
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, lostTip, flailTime);

  useFrame(({ camera, clock }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'lost')) return;
    const t = clock.elapsedTime;
    const r = reaction.current;
    stepReaction(r, t, Math.min(delta, 0.05));
    const drift = driftRef.current;
    if (!drift) return;
    // A nudge sends it tumbling faster, limbs flailing, until it slows again
    const flail = trickProgress(r, flailTime);
    const tumble = flail >= 0 ? easeInOut(flail) * Math.PI * 3 : 0;
    const shake = flail >= 0 ? Math.sin(flail * Math.PI) * Math.sin(t * 28) * 0.12 : 0;
    drift.rotation.set(
      Math.sin(t * 0.11) * 0.5 + tumble,
      -0.5 + Math.sin(t * 0.07) * 0.7 + shake,
      0.35 + Math.sin(t * 0.09 + 1) * 0.4 + tumble * 0.4
    );
    astronaut.act({
      t,
      from: 'drift',
      to: 'wave',
      blend: flail >= 0 ? Math.sin(flail * Math.PI) * 0.5 : 0,
      yaw: r.yaw,
      pitch: r.pitch,
      typing: 0,
      waving: flail >= 0 ? Math.sin(flail * Math.PI) : 0,
      life: 1.6,
    });
    drift.scale.setScalar(1 + r.amount * 0.05);
    drift.position.set(Math.sin(t * 0.2) * 0.6, Math.cos(t * 0.17) * 0.4, Math.sin(t * 0.1) * 0.8);
    const wreck = wreckRef.current;
    if (wreck) wreck.rotation.set(0.4 + t * 0.03, t * 0.05, 0.3 + t * 0.02);
  });

  return (
    <StationScope station="lost">
      <group ref={groupRef} position={stationPositions.lost}>
        {/* What's left of the module it drifted from */}
        <group position={[-3.2, 1.2, -6]}>
          <group ref={wreckRef}>
            <StationHull station="lost" height={2.3} theme={theme} />
            <NavLights lights={[{ position: [0.3, 1.05, 0.4], kind: 'white', phase: 0.3 }]} />
          </group>
        </group>
        <group ref={driftRef}>
          <mesh visible={false} material={invisible} {...handlers}>
            <capsuleGeometry args={[0.8, 2.2, 4, 12]} />
          </mesh>
          <Model
            url={heroUrl('astronaut', lite)}
            height={3.6}
            facing={0}
            theme={theme}
            prepare={astronaut.prepare}
          />
        </group>
      </group>
    </StationScope>
  );
}
