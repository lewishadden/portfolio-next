'use client';

import { createContext, useContext, useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Camera, Material, Object3D, ShaderMaterial, Sphere, Vector3 } from 'three';

import { applyGlowTheme, chargeWith } from './materials';
import { stationPower } from './power';
import { isWideViewport, stationPositions } from './stations';
import { palettes } from './utils';

import type { StationKey } from './stations';
import type { WorldPalette, WorldTheme } from './utils';

/** Lite devices (phones, touch): lighter hulls, no shadows, fewer particles */
export const LiteContext = createContext(false);
export const useLite = () => useContext(LiteContext);

export function useWide() {
  return useThree((s) => isWideViewport(s.size.width, s.size.height));
}

/**
 * Builds a station's materials for the current theme and disposes the previous set.
 * `factory` must be a stable module-level function. With `station`, its
 * glows follow that station's power (power.tsx).
 */
export function useThemedMaterials<T extends Record<string, Material>>(
  factory: (palette: WorldPalette) => T,
  theme: WorldTheme,
  station?: StationKey
): T {
  const materials = useMemo(() => {
    const built = factory(palettes[theme]);
    for (const material of Object.values(built)) {
      if (!(material instanceof ShaderMaterial)) continue;
      applyGlowTheme(material, theme);
      if (station) chargeWith(material, stationPower[station].charge);
    }
    return built;
  }, [factory, theme, station]);

  useEffect(
    () => () => {
      for (const material of Object.values(materials)) material.dispose();
    },
    [materials]
  );

  return materials;
}

/** Bodies free roam can't fly into, besides the stations' hulls (the gas giant), in world space */
export const solidBodies = new Set<Sphere>();

const stationVector = new Vector3();

/** How far away stations still draw: about where the fog swallows them */
let viewRange = 115;

/** Free roam pushes the fog (and so this) out, so distant stations stay in sight */
export function setViewRange(range: number) {
  viewRange = range;
}

/**
 * Hides a station (and lets its frame callback bail out early) once the
 * camera is far away — beyond the fog it would be invisible anyway.
 */
export function stationInRange(group: Object3D | null, camera: Camera, key: StationKey) {
  if (!group) return false;
  stationVector.fromArray(stationPositions[key]);
  const near = camera.position.distanceToSquared(stationVector) < viewRange * viewRange;
  group.visible = near;
  return near;
}
