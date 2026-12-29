import { useSyncExternalStore } from 'react';

/* ------------------------------------------------------------------
   Getting the 3D world ready on a full page load. The page is there to
   read, scroll and use from its first frame; nothing here covers or holds
   it. Meanwhile the world reports its progress as it fetches the 3D
   chunk, downloads models and warms up shaders, and says when its first
   view is ready (`readyBoot`). Then it fades up behind the copy and the
   camera sets off (`finishBoot`).

   So `useBooted()` / `whenBooted()` mean "the world is ready and showing",
   for things that belong to the world's opening. Page copy never waits for
   them. Without the world (switched off, no WebGL, Save-Data) there is
   nothing to wait for and they are true as soon as the app runs.

   ThemeScript shows the progress mark (html[data-boot="loading"],
   components/BootScreen) before first paint when the world is going to
   run. No three.js here: it ships with the DOM bundle.
   ------------------------------------------------------------------ */

/** What the progress mark says it is doing, step by step */
export const bootSteps = [
  'Charting the stations',
  'Loading the 3D world',
  'Bringing the stations in',
  'Warming up the engines',
  'Clear for launch',
] as const;

/** The mark is up, fading (the world is showing), or gone */
export type BootPhase = 'loading' | 'leaving' | 'gone';

const state = {
  phase: 'loading' as BootPhase,
  /** 0..1, never goes backwards */
  progress: 0,
  /** Index into bootSteps */
  step: 0,
  /** Everything the first view needs has loaded */
  ready: false,
  /** The world is showing (or won't be): its opening may start */
  done: false,
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const bootState = () => state;

export function onBoot(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Progress so far (kept below 1 until ready) and, optionally, the step it has reached */
export function reportBoot(progress: number, step = state.step) {
  if (state.ready) return;
  const next = Math.max(state.progress, Math.min(progress, 0.98));
  const nextStep = Math.max(state.step, Math.min(step, bootSteps.length - 2));
  if (next === state.progress && nextStep === state.step) return;
  state.progress = next;
  state.step = nextStep;
  notify();
}

/** Everything the first view needs has loaded: the mark completes and the world shows */
export function readyBoot() {
  if (state.ready) return;
  state.ready = true;
  state.progress = 1;
  state.step = bootSteps.length - 1;
  notify();
}

/** The world shows (or there is none this visit): the opening starts */
export function finishBoot() {
  if (state.done) return;
  state.ready = true;
  state.progress = 1;
  state.done = true;
  state.phase = 'leaving';
  const root = document.documentElement;
  if (root.dataset.boot) root.dataset.boot = 'leaving';
  notify();
}

/** The mark has faded, or there was nothing to wait for */
export function clearBoot() {
  if (state.phase === 'gone') return;
  finishBoot();
  state.phase = 'gone';
  delete document.documentElement.dataset.boot;
  notify();
}

const readPhase = () => state.phase;
const serverPhase = (): BootPhase => 'loading';

export function useBootPhase() {
  return useSyncExternalStore(onBoot, readPhase, serverPhase);
}

export const isBooted = () => state.done;

/** Runs `callback` once the world is showing (at once if it is); returns a cancel */
export function whenBooted(callback: () => void) {
  if (state.done) {
    callback();
    return () => {};
  }
  const stop = onBoot(() => {
    if (!state.done) return;
    stop();
    callback();
  });
  return stop;
}

const serverBooted = () => false;

/** True once the world is ready and showing, or there is none this visit */
export function useBooted() {
  return useSyncExternalStore(onBoot, isBooted, serverBooted);
}
