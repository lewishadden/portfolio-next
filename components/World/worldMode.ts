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

export interface WorldModeState {
  mode: WorldMode;
  /** Index into tourStops while touring */
  tourStop: number;
}

export const tourStops: readonly StationKey[] = navigableStations;

const initial: WorldModeState = { mode: 'page', tourStop: 0 };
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
  startTour: () => set({ mode: 'tour', tourStop: 0 }),
  /** Moves to the next stop, or ends the tour after the last one */
  advanceTour: () =>
    state.tourStop < tourStops.length - 1
      ? set({ tourStop: state.tourStop + 1 })
      : set({ mode: 'page', tourStop: 0 }),
  startExplore: () => set({ mode: 'explore' }),
  exit: () => {
    unlockPointer();
    set({ mode: 'page', tourStop: 0 });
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
 */
export function launchWorldMode(mode: 'tour' | 'explore', enableWorld: () => void) {
  const start = mode === 'tour' ? worldMode.startTour : worldMode.startExplore;
  // The last request wins: two waiting at once would start one after the other
  cancelLaunch();
  if (worldReady()) {
    start();
    // Still inside the click or key press that asked for it, which the lock needs
    if (mode === 'explore') lockPointer();
    return;
  }
  enableWorld();
  setLaunch({ mode, status: 'waiting' });
  const began = Date.now();
  launchTimer = window.setInterval(() => {
    const waited = Date.now() - began;
    if (worldReady()) {
      cancelLaunch();
      start();
    } else if (waited > offFor && document.documentElement.dataset.world !== 'on') {
      window.clearInterval(launchTimer);
      setLaunch(switchedOff() ? null : { mode, status: 'failed' });
    } else if (waited > lateAfter) {
      setLaunch({ mode, status: 'late' });
    } else if (waited > slowAfter) {
      setLaunch({ mode, status: 'slow' });
    }
  }, 150);
}
