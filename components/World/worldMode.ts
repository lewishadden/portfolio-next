'use client';

import { useSyncExternalStore } from 'react';

import { lockPointer, unlockPointer } from './pointerLock';
import { navigableStations } from './routes';
import { emitCue } from './worldStore';

import type { StationKey } from './routes';

/**
 * What the world is doing: following the page ('page'), flying the guided
 * tour ('tour'), or handing the camera to the visitor ('explore'). A tiny
 * external store so the header, overlays and the canvas share it without
 * re-rendering the page. No three.js imports: it ships with the DOM bundle.
 */
export type WorldMode = 'page' | 'tour' | 'explore';

/** The very thing a stop is there to show, past the station it is at (tourFocus.ts) */
export type TourFocus =
  | { on: 'project'; index: number }
  /** `companies`: every role's employer, newest first, which the tower is spaced by (tower.ts) */
  | { on: 'role'; index: number; companies: string[] }
  | { on: 'skill'; name: string; category: string }
  | { on: 'recommendations' };

/** A stop on a tour made for one visitor, with a caption of its own (RoleTour) */
export interface TourStop {
  station: StationKey;
  focus?: TourFocus;
  label: string;
  title: string;
  text: string;
  /** What proves it: a page of the site, or a file */
  link: { href: string; text: string; file?: boolean };
}

export interface WorldModeState {
  mode: WorldMode;
  /** Index into tourStops (or the route's stops) while touring */
  tourStop: number;
  /** A tour made for one visitor; null for the guided tour of every station */
  route: readonly TourStop[] | null;
}

export const tourStops: readonly StationKey[] = navigableStations;

/** The station the tour is at, or the one `ahead` stops on (round to the first after the last) */
export function tourStation({ tourStop, route }: WorldModeState, ahead = 0): StationKey {
  const stops = route?.map(({ station }) => station) ?? tourStops;
  return stops[(tourStop + ahead) % stops.length];
}

const initial: WorldModeState = { mode: 'page', tourStop: 0, route: null };
let state = initial;
const listeners = new Set<() => void>();

function set(next: Partial<WorldModeState>) {
  const previous = state;
  state = { ...state, ...next };
  if (state.mode !== previous.mode) emitCue(state.mode === 'page' ? 'blip' : 'select');
  else if (state.tourStop !== previous.tourStop) emitCue('blip');
  listeners.forEach((listener) => listener());
}

export const worldMode = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** The guided tour of every station, or a route of its own */
  startTour: (route: readonly TourStop[] | null = null) =>
    set({ mode: 'tour', tourStop: 0, route: route?.length ? route : null }),
  /** Moves to the next stop, or ends the tour after the last one */
  advanceTour: () =>
    state.tourStop < (state.route ?? tourStops).length - 1
      ? set({ tourStop: state.tourStop + 1 })
      : set(initial),
  /** Back to the stop before, if there is one */
  retreatTour: () => {
    if (state.tourStop > 0) set({ tourStop: state.tourStop - 1 });
  },
  startExplore: () => set({ mode: 'explore', route: null }),
  exit: () => {
    unlockPointer();
    set(initial);
  },
};

export function useWorldMode() {
  return useSyncExternalStore(worldMode.subscribe, worldMode.get, () => initial);
}

const worldReady = () =>
  document.documentElement.dataset.world === 'on' && !!document.querySelector('.world--ready');

/** Asked for a mode the world isn't ready for: how the wait for it is going (LaunchNotice shows it) */
export interface WorldLaunch {
  mode: Exclude<WorldMode, 'page'>;
  /**
   * 'waiting' for the world, 'slow' (still loading), 'late' (long enough to
   * offer another go, though it still starts if it gets there), or 'failed'
   */
  status: 'waiting' | 'slow' | 'late' | 'failed';
  /** The tour's route, if it has its own */
  route: readonly TourStop[] | null;
}

/** How long the world takes before the wait is explained, and before a fresh start is offered (ms) */
const slowAfter = 9_000;
const lateAfter = 30_000;
/** Switched on but still marked off after this: it can't run here (ms) */
const offFor = 600;

let launch: WorldLaunch | null = null;
let launchTimer = 0;
const launchListeners = new Set<() => void>();

function setLaunch(next: WorldLaunch | null) {
  if (launch?.mode === next?.mode && launch?.status === next?.status) return;
  launch = next;
  launchListeners.forEach((listener) => listener());
}

const readLaunch = () => launch;
const noLaunch = () => null;
function subscribeLaunch(listener: () => void) {
  launchListeners.add(listener);
  return () => {
    launchListeners.delete(listener);
  };
}

export function useWorldLaunch(): WorldLaunch | null {
  return useSyncExternalStore(subscribeLaunch, readLaunch, noLaunch);
}

/** Stops waiting for the world (or puts away the news that it didn't start) */
export function cancelLaunch() {
  window.clearInterval(launchTimer);
  setLaunch(null);
}

/** The visitor's own switch, rather than a world that can't run */
function switchedOff() {
  try {
    return localStorage.getItem('world') === 'off';
  } catch {
    return false;
  }
}

/**
 * Starts the tour or explore mode, first turning the 3D world on (and
 * waiting for it to appear) if it isn't running. `enableWorld` switches it
 * on; the wait, and a world that fails to start, show in LaunchNotice.
 * `route` is a tour's own stops, in place of every station.
 */
export function launchWorldMode(
  mode: 'tour' | 'explore',
  enableWorld: () => void,
  route: readonly TourStop[] | null = null
) {
  const start = mode === 'tour' ? () => worldMode.startTour(route) : worldMode.startExplore;
  // The last request wins: two waiting at once would start one after the other
  cancelLaunch();
  if (worldReady()) {
    start();
    // Still inside the click or key press that asked for it, which the lock needs
    if (mode === 'explore') lockPointer();
    return;
  }
  enableWorld();
  setLaunch({ mode, status: 'waiting', route });
  const began = Date.now();
  launchTimer = window.setInterval(() => {
    const waited = Date.now() - began;
    if (worldReady()) {
      cancelLaunch();
      start();
    } else if (waited > offFor && document.documentElement.dataset.world !== 'on') {
      window.clearInterval(launchTimer);
      setLaunch(switchedOff() ? null : { mode, status: 'failed', route });
    } else if (waited > lateAfter) {
      setLaunch({ mode, status: 'late', route });
    } else if (waited > slowAfter) {
      setLaunch({ mode, status: 'slow', route });
    }
  }, 150);
}
