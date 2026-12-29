import { Vector3 } from 'three';

import type { StationKey } from './routes';
import type { WorldTheme } from './utils';

/**
 * Fixed features of the sky, shared by everything lit by or drawn in it:
 * the sun (key light, shadows, sky glow, flare, the planet's terminator)
 * and the landmark planet and moon.
 */

/** Towards the sun: from the left and a little above, square on to the stations' cameras, so everything is half lit */
export const sunDirection = new Vector3(-0.8, 0.42, -0.08).normalize();
const restingSun = sunDirection.clone();

/**
 * Stations with a sun of their own on the dark theme: over the contact
 * station's Earth it stands where the real one does (stations/Earth.tsx
 * writes it). `sunDirection` itself turns to it as the camera arrives, so
 * the light, the shadows, the flare and the Earth's terminator all agree
 */
export const stationSun: Partial<Record<StationKey, Vector3>> = {};
export const sunOver = (station: StationKey, theme: WorldTheme) =>
  (theme === 'dark' && stationSun[station]) || restingSun;

const turnAxis = new Vector3();

/** Turns the sun towards the one over a station, `share` of the way (0..1) */
export function turnSun(station: StationKey, theme: WorldTheme, share: number) {
  const target = sunOver(station, theme);
  const angle = sunDirection.angleTo(target);
  if (angle < 1e-4) return;
  turnAxis.crossVectors(sunDirection, target);
  // Straight across the sky: any way round will do
  if (turnAxis.lengthSq() < 1e-6) turnAxis.set(0, 1, 0);
  sunDirection.applyAxisAngle(turnAxis.normalize(), angle * share).normalize();
}

/** The giant planet hanging below the stations, and its moon (world space, never fogged) */
export const planet = { position: new Vector3(560, -470, -1050), radius: 150 };
export const moon = { position: new Vector3(820, -90, -1250), radius: 30 };
