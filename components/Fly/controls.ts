import type { Stick } from '@/utils/live/protocol';

/* ------------------------------------------------------------------
   The phone's own side of the flight stick: how it is held becomes turn
   and pitch, and thumbs become throttle, boost, rise and sink. Plain state
   the page writes to and a timer reads, so nothing re-renders at thirty
   times a second.
   ------------------------------------------------------------------ */

/** Lean for full deflection (radians): to the side, and forwards or back */
const range = { roll: 0.56, pitch: 0.46 };
/** How fast steering follows the sensor: takes out the tremor of a hand */
const follow = 0.35;

export const controls = {
  /** -1..1: where the phone leans, or the on-screen stick is held */
  x: 0,
  y: 0,
  throttle: 0,
  lift: 0,
  boost: false,
  dock: false,
};

/** What goes to the desktop. Boost flies ahead by itself, so one thumb is enough */
export const readControls = (n: number): Stick => ({
  ...controls,
  n,
  throttle: controls.boost ? 1 : controls.throttle,
});

export function centreControls() {
  controls.x = 0;
  controls.y = 0;
  controls.throttle = 0;
  controls.lift = 0;
  controls.boost = false;
  controls.dock = false;
}

const clamp = (value: number) => Math.min(Math.max(value, -1), 1);
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** How the phone is held, as the screen sees it: leaning to the right, and tipped up towards you */
export interface Hold {
  roll: number;
  pitch: number;
}

/**
 * Reads a hold from the sensor's angles, whichever way round the screen is.
 * It works from which way is up (the last row of the device's rotation), so
 * compass heading never comes into it, nor do the jumps the raw angles make
 * as the phone nears upright.
 */
export function holdFrom(beta: number, gamma: number, screenAngle: number): Hold {
  const [b, g, a] = [radians(beta), radians(gamma), radians(screenAngle)];
  const up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
  const x = up[0] * Math.cos(a) - up[1] * Math.sin(a);
  const y = up[0] * Math.sin(a) + up[1] * Math.cos(a);
  return { roll: Math.asin(clamp(-x)), pitch: Math.atan2(y, up[2]) };
}

/** Steering for a hold, measured from the one that means straight ahead: back is up, like a stick */
export function steerFrom(hold: Hold, level: Hold) {
  const lean = Math.atan2(Math.sin(hold.pitch - level.pitch), Math.cos(hold.pitch - level.pitch));
  return { x: clamp((hold.roll - level.roll) / range.roll), y: clamp(-lean / range.pitch) };
}

type MotionPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Asks to use the motion sensors, where a browser wants asking (iPhones). Call it from a tap */
export async function askForMotion() {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  const { requestPermission } = DeviceOrientationEvent as unknown as MotionPermission;
  if (!requestPermission) return true;
  try {
    return (await requestPermission.call(DeviceOrientationEvent)) === 'granted';
  } catch {
    return false;
  }
}

/** Longest to wait for the sensor's first word before taking it there is none (ms) */
const patience = 900;

/**
 * Steers by how the phone is held. The first reading is straight ahead, as is
 * one after `level()`. `onMissing` is called when nothing comes from the
 * sensor: a phone without one, or a page that isn't allowed to read it.
 */
export function steerByTilt(onMissing: () => void) {
  let level: Hold | null = null;
  let last: Hold | null = null;
  const timer = window.setTimeout(() => {
    if (!last) onMissing();
  }, patience);
  const onTilt = ({ beta, gamma }: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return;
    const angle = window.screen.orientation?.angle ?? 0;
    last = holdFrom(beta, gamma, angle);
    level ??= last;
    const { x, y } = steerFrom(last, level);
    controls.x += (x - controls.x) * follow;
    controls.y += (y - controls.y) * follow;
  };
  // Turned round: how it is held now is the new straight ahead
  const relevel = () => {
    level = null;
  };
  window.addEventListener('deviceorientation', onTilt);
  window.screen.orientation?.addEventListener?.('change', relevel);
  return {
    level: relevel,
    stop: () => {
      window.clearTimeout(timer);
      window.removeEventListener('deviceorientation', onTilt);
      window.screen.orientation?.removeEventListener?.('change', relevel);
    },
  };
}

/** Keeps the screen on while the page is in front, where the browser can */
export function keepAwake() {
  let lock: WakeLockSentinel | null = null;
  let over = false;
  const take = async () => {
    if (over || document.hidden || !('wakeLock' in navigator)) return;
    try {
      const taken = await navigator.wakeLock.request('screen');
      if (over) void taken.release();
      else lock = taken;
    } catch {
      // Low battery, or not allowed: the phone may dim, and picks up again when woken
    }
  };
  // The browser lets go of it whenever the page is hidden
  document.addEventListener('visibilitychange', take);
  void take();
  return () => {
    over = true;
    document.removeEventListener('visibilitychange', take);
    void lock?.release().catch(() => undefined);
  };
}
