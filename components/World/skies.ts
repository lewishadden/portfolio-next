/**
 * The colour script: which painted sky each station sits under, and the
 * light that goes with it. No three.js here, so DOM code can read it.
 *
 * The plates are 21:9 stills (scripts/optimize-skies.mjs), each composed
 * with a dark, quiet left third for the page's copy. Nebula.tsx wraps the
 * current one round the world and lights the scene with it; Lighting.tsx
 * follows with the key, fill and shadow box.
 */
import type { StationKey } from './routes';

type Theme = 'dark' | 'light';

export interface Sky {
  /** File in public/static/skies/{hd,sd} */
  plate: string;
  /** Which way the plate's centre faces: radians right of -Z, and up */
  yaw: number;
  pitch: number;
  /** How brightly the plate shows behind the scene, and in reflections */
  exposure: number;
  reflection: number;
  /** The sky past the plate's edges, and the fog */
  base: string;
  /** Sunlight */
  key: string;
  keyIntensity: number;
  /** Skylight: from above and below */
  above: string;
  below: string;
  fill: number;
  /** Dust drifting near the station (GasClouds) */
  gas: string;
}

const dark = (sky: Partial<Sky> & Pick<Sky, 'plate' | 'base'>): Sky => ({
  yaw: 0,
  pitch: 0,
  exposure: 0.62,
  reflection: 1.1,
  key: '#fff0dc',
  keyIntensity: 4.6,
  above: '#5b6b8c',
  below: '#1a1410',
  fill: 0.42,
  gas: '#8d93a8',
  ...sky,
});

const dawn = (sky: Partial<Sky> = {}): Sky => ({
  plate: 'dawn',
  yaw: 0,
  pitch: 0,
  exposure: 1,
  reflection: 1,
  base: '#dfe5f2',
  key: '#ffe3c2',
  keyIntensity: 3.2,
  above: '#cfdcf5',
  below: '#f3ddd0',
  fill: 0.9,
  gas: '#fff4ea',
  ...sky,
});

export const skies: Record<Theme, Record<StationKey, Sky>> = {
  dark: {
    // The planet's limb rides low across the frame, the sun about to rise over its left end
    home: dark({
      plate: 'home',
      gas: '#c58a6c',
      pitch: 0.2,
      base: '#04090f',
      above: '#4d6f8c',
      below: '#3a2016',
    }),
    about: dark({
      plate: 'about',
      gas: '#d3a263',
      base: '#080506',
      key: '#ffe2b8',
      above: '#6b5470',
      below: '#3a2412',
    }),
    experience: dark({
      plate: 'experience',
      // The pillars behind the tower, their dark side behind the copy
      yaw: 0.2,
      gas: '#6fae9c',
      base: '#030a09',
      key: '#fff0cf',
      above: '#3f7f78',
      below: '#2a2212',
    }),
    projects: dark({
      plate: 'projects',
      gas: '#7d99c0',
      base: '#05070d',
      key: '#eef3ff',
      above: '#6681ab',
      below: '#12161f',
      exposure: 0.5,
    }),
    skills: dark({
      plate: 'skills',
      gas: '#b2647f',
      base: '#06050d',
      key: '#ffe9e4',
      above: '#7a4a78',
      below: '#1a1030',
    }),
    contact: dark({
      plate: 'contact',
      gas: '#7f879c',
      base: '#020203',
      key: '#fff8ec',
      above: '#3c4a66',
      below: '#0c0f18',
      // Dense with stars: any brighter and they compete with the copy
      exposure: 0.4,
    }),
    lost: dark({
      plate: 'lost',
      base: '#030303',
      key: '#ffd9b8',
      keyIntensity: 2.6,
      above: '#4a3a3a',
      below: '#1c0d08',
      fill: 0.22,
      exposure: 0.8,
    }),
  },
  light: {
    home: dawn(),
    about: dawn({ yaw: 0.25 }),
    experience: dawn(),
    projects: dawn({ yaw: 0.1 }),
    skills: dawn({ yaw: 0.35 }),
    // The horizon drops out from behind the globe, which hangs in clear sky like a daytime moon
    contact: dawn({ yaw: -0.1, pitch: -0.17 }),
    lost: dawn({ yaw: 0.3 }),
  },
};

export const skyUrl = (plate: string, lite: boolean) =>
  `/static/skies/${lite ? 'sd' : 'hd'}/${plate}.avif`;

/**
 * What the sun's shadows cover at each station: a box around its hull and
 * its hero (station-local centre, half-size). Tight, so the shadow map's
 * resolution goes where it is seen.
 */
export const shadowBoxes: Record<StationKey, { centre: [number, number, number]; half: number }> = {
  home: { centre: [2, 1.4, -8], half: 14 },
  about: { centre: [-1.6, 1.8, -7], half: 11 },
  experience: { centre: [0, 0, -4], half: 12 },
  projects: { centre: [0, 0, 0], half: 11 },
  skills: { centre: [0, 0, 0], half: 11 },
  contact: { centre: [2, 0.6, -3], half: 11 },
  lost: { centre: [-1.4, 0.5, -3], half: 8 },
};
