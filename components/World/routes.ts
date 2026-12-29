import { isRolePath } from 'utils/rolePaths';

import { assetUrl } from './assetUrl';

/**
 * Route → station mapping. Deliberately free of three.js imports: the root
 * layout's World gate uses it, and anything it imports lands in the main bundle.
 */
export const stationKeys = [
  'home',
  'about',
  'experience',
  'projects',
  'skills',
  'contact',
  'lost',
] as const;

export type StationKey = (typeof stationKeys)[number];

/**
 * Where each route lives in space. Stations are spread far enough apart that
 * the camera visibly travels (and passes stars/dust) between them.
 */
export const stationPositions: Record<StationKey, [number, number, number]> = {
  home: [0, 0, 0],
  about: [48, 12, -36],
  experience: [-42, -4, -82],
  projects: [36, -16, -132],
  skills: [-36, 14, -178],
  contact: [8, -6, -226],
  lost: [96, 44, 34],
};

/** The page each station belongs to ('lost' is the 404 and has no page of its own) */
export const stationPaths: Record<StationKey, string> = {
  home: '/',
  about: '/about',
  experience: '/experience',
  projects: '/projects',
  skills: '/skills',
  contact: '/contact',
  lost: '/404',
};

/** Names shown on beacons, the radar and the tour: the page, and the craft that hosts it */
export const stationNames: Record<StationKey, { page: string; craft: string }> = {
  home: { page: 'Home', craft: 'Gateway hub' },
  about: { page: 'About', craft: 'Crew habitat' },
  experience: { page: 'Experience', craft: 'Tether array' },
  projects: { page: 'Projects', craft: 'Fabrication yard' },
  skills: { page: 'Skills', craft: 'Research outpost' },
  contact: { page: 'Contact', craft: 'Comms array' },
  lost: { page: 'Lost signal', craft: 'Derelict' },
};

/** Stations you can fly to (the 404 derelict is only found by getting lost) */
export const navigableStations = stationKeys.filter((key) => key !== 'lost');

export function stationForPath(pathname: string): StationKey {
  if (pathname === '/') return 'home';
  // The pages made for a job application (/for/<company>) open at the front door too
  if (isRolePath(pathname)) return 'home';
  const segment = pathname.split('/')[1] as StationKey;
  return stationKeys.includes(segment) && segment !== 'lost' && segment !== 'home'
    ? segment
    : 'lost';
}

/** GLB each station loads (optimised with scripts/optimize-models.mjs) */
export const stationModels: Partial<Record<StationKey, string>> = {
  experience: '/static/models/satellite.glb',
};

/** Photoreal hero models, in a desktop and a lite build (scripts/optimize-heroes.mjs) */
export type Hero = 'astronaut' | 'gate' | 'asteroid' | 'ship';
export const heroUrl = (hero: Hero, lite: boolean) =>
  `/static/models/heroes/${lite ? 'sd' : 'hd'}/${hero}.glb`;

/** The heroes each station shows */
const stationHeroes: Partial<Record<StationKey, Hero[]>> = {
  home: ['astronaut', 'gate'],
  about: ['astronaut'],
  contact: ['ship'],
  lost: ['astronaut'],
};

/**
 * The contact station's maps of the Earth (scripts/optimize-earth.mjs): land
 * and sea in colour, city lights with the land mask, and the clouds
 */
export const earthMaps = (lite: boolean) =>
  ['day', 'data', 'clouds'].map((name) => `/static/earth/${lite ? 'sd' : 'hd'}/${name}.avif`);

/** Matches World's `lite` flag: phones and touch devices get the lighter hulls */
export const liteQuery = '(max-width: 760px), (pointer: coarse)';

/**
 * Each station's hull (scripts/optimize-stations.mjs): hd for desktops,
 * sd (fewer triangles, smaller textures) for lite devices.
 */
export const hullUrl = (key: StationKey, lite: boolean) =>
  `/static/models/stations/${lite ? 'sd' : 'hd'}/${key}.glb`;

const prefetched = new Set<string>();

/** Fetches a URL once, at low priority, into the HTTP cache (plain fetch, no three.js) */
export function prefetch(address: string) {
  const url = assetUrl(address);
  if (prefetched.has(url)) return;
  prefetched.add(url);
  fetch(url, { priority: 'low' } as RequestInit).catch(() => prefetched.delete(url));
}

/**
 * Warms the HTTP cache with the models for the station a link leads to, so
 * they are already downloaded when the camera arrives (instead of the
 * hologram placeholder showing mid-flight). Plain fetch, no three.js here.
 */
export function prefetchStationModel(pathname: string) {
  const key = stationForPath(pathname);
  const model = stationModels[key];
  const lite = window.matchMedia(liteQuery).matches;
  if (model) prefetch(model);
  for (const hero of stationHeroes[key] ?? []) prefetch(heroUrl(hero, lite));
  prefetch(hullUrl(key, lite));
  if (key === 'contact') earthMaps(lite).forEach(prefetch);
}
