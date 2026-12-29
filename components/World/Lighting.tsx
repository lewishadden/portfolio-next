'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { easing } from 'maath';
import { DirectionalLight, HemisphereLight, Object3D, Vector3 } from 'three';

import { shadowBoxes, skies } from './skies';
import { sunDirection, turnSun } from './sky';
import { stationPositions } from './stations';

import type { StationKey } from './stations';
import type { WorldTheme } from './utils';

const focus = new Vector3();
const position = new Vector3();

/** Fits the sun's shadow camera round a station's box; the size only changes as the station does */
function fitShadow(sun: DirectionalLight, half: number) {
  const { camera } = sun.shadow;
  if (camera.right === half) return;
  camera.left = camera.bottom = -half;
  camera.right = camera.top = half;
  camera.updateProjectionMatrix();
}

/**
 * One hard sun lights the whole world, from the same direction as the glow
 * in the sky, and the sky itself fills the shadows a little (the environment
 * map does most of that). Colours and strengths come from the station's sky
 * (skies.ts) and ease across as the camera flies. Its shadow camera sits on
 * the active station's box, so hull and hero are both inside it.
 */
export function Lighting({
  theme,
  station,
  shadows,
}: {
  theme: WorldTheme;
  station: StationKey;
  shadows: boolean;
}) {
  const sunRef = useRef<DirectionalLight>(null);
  const skyRef = useRef<HemisphereLight>(null);
  const targetRef = useRef<Object3D>(null);
  const started = useRef(false);
  const sky = skies[theme][station];

  useEffect(() => {
    const sun = sunRef.current;
    const target = targetRef.current;
    if (sun && target) sun.target = target;
  }, []);

  useFrame(({ camera, frameloop }, delta) => {
    const sun = sunRef.current;
    const fill = skyRef.current;
    const target = targetRef.current;
    if (!sun || !fill || !target) return;
    const dt = Math.min(delta, 0.05);
    const box = shadowBoxes[station];
    focus.fromArray(stationPositions[station]);
    position.fromArray(box.centre).add(focus);
    // Follow the camera while it travels, or down the experience beam
    if (camera.position.distanceTo(focus) > 40) position.copy(camera.position);
    else position.y += Math.min(0, camera.position.y - focus.y);
    if (started.current) {
      easing.damp3(target.position, position, 0.35, dt);
      easing.dampC(sun.color, sky.key, 0.5, dt);
      easing.damp(sun, 'intensity', sky.keyIntensity, 0.5, dt);
      easing.dampC(fill.color, sky.above, 0.5, dt);
      easing.dampC(fill.groundColor, sky.below, 0.5, dt);
      easing.damp(fill, 'intensity', sky.fill, 0.5, dt);
    } else {
      started.current = true;
      target.position.copy(position);
      sun.color.set(sky.key);
      sun.intensity = sky.keyIntensity;
      fill.color.set(sky.above);
      fill.groundColor.set(sky.below);
      fill.intensity = sky.fill;
    }
    // Drawing on demand (reduced motion) there are no frames to turn it over
    turnSun(station, theme, frameloop === 'demand' ? 1 : 1 - Math.exp(-3.5 * dt));
    fitShadow(sun, box.half);
    sun.position.copy(target.position).addScaledVector(sunDirection, 60);
  });

  return (
    <>
      <hemisphereLight ref={skyRef} />
      <object3D ref={targetRef} />
      <directionalLight
        ref={sunRef}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
        shadow-camera-near={1}
        shadow-camera-far={140}
      />
    </>
  );
}
