'use client';

import { useSyncExternalStore } from 'react';

import { climbRole } from './tower';
import { emitCue, worldStore } from './worldStore';

/* ------------------------------------------------------------------
   "Replay the climb": the camera drops to the foot of the experience
   tower and rides it back up, from the first role to the latest. This
   runs the clock and writes worldStore.climb, which the camera
   (tower.ts) and the modules' lights follow; the page shows each role's
   title as it passes (components/Experience/Climb). DOM only.
   ------------------------------------------------------------------ */

/** Seconds to get down to the foot, up again, and to hold at the top */
const timing = { down: 2.6, up: 10, hold: 1.1 };
/** Seconds each role holds when it steps rather than moves */
const stepTime = 1.25;

export interface ClimbState {
  phase: 'idle' | 'down' | 'up';
  /** Index of the role being passed (-1 before the first) */
  role: number;
}

const idle: ClimbState = { phase: 'idle', role: -1 };
let state = idle;
let frame = 0;
const listeners = new Set<() => void>();

function set(next: ClimbState) {
  if (next.phase === state.phase && next.role === state.role) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export function onClimb(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => state;
const readIdle = () => idle;
export const useClimb = () => useSyncExternalStore(onClimb, read, readIdle);
export const climbing = () => state.phase !== 'idle';

const ease = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
/** Sets off gently and slows into the top, steady in between */
const cruise = (x: number) => {
  const ramp = 0.12;
  const reach = 1 - ramp;
  if (x < ramp) return (x * x) / (2 * ramp * reach);
  if (x > 1 - ramp) return 1 - ((1 - x) * (1 - x)) / (2 * ramp * reach);
  return (x - ramp / 2) / reach;
};

/** Ends the replay where it is; `done` is told which role it had got to */
export function stopClimb() {
  if (state.phase === 'idle') return -1;
  cancelAnimationFrame(frame);
  const at = state.role;
  worldStore.climb = -1;
  set(idle);
  return at;
}

/**
 * Plays the climb and calls `onEnd` at the top. With `still` (reduced
 * motion) nothing travels: the camera cuts from role to role, held through
 * worldStore.roleFocus as the page would
 */
export function startClimb({ still, onEnd }: { still: boolean; onEnd: () => void }) {
  if (state.phase !== 'idle') return;
  const stops = worldStore.roleStops;
  if (!stops.length) return;
  const last = stops.length - 1;
  // Its own clock, never more than a tenth of a second a frame: where frames are
  // slow (or stop, in a tab left behind) the climb slows with the camera rather
  // than passing roles nobody saw
  let clock = 0;
  let before = performance.now();
  const elapsed = () => {
    const now = performance.now();
    clock += Math.min((now - before) / 1000, 0.1);
    before = now;
    return clock;
  };
  emitCue('select');

  const finish = () => {
    stopClimb();
    onEnd();
  };

  const step = () => {
    const at = last - Math.floor(elapsed() / stepTime);
    if (at < 0) return finish();
    worldStore.roleFocus = at;
    worldStore.roleLadder = 0;
    set({ phase: 'up', role: at });
    frame = requestAnimationFrame(step);
  };

  const ride = () => {
    const t = elapsed();
    if (t > timing.down + timing.up + timing.hold) return finish();
    if (t < timing.down) {
      worldStore.climb = 1 - ease(t / timing.down);
      set({ phase: 'down', role: -1 });
    } else {
      const up = cruise(Math.min(1, (t - timing.down) / timing.up));
      worldStore.climb = up;
      const role = climbRole(up, stops);
      if (role !== state.role && state.phase === 'up') emitCue('blip');
      set({ phase: 'up', role });
    }
    frame = requestAnimationFrame(ride);
  };

  if (still) step();
  else ride();
}
