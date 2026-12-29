import { exploreInput, setAutopilot, worldStore } from './worldStore';

import type { Stick } from '@/utils/live/protocol';

/* ------------------------------------------------------------------
   A phone as the flight stick (components/Live/phone hands its messages
   over). They come about thirty times a second, unevenly; the controls
   ease towards the latest one every frame and go into the same
   `exploreInput` the mouse, the keys and the thumbsticks write. If the
   phone goes quiet the controls centre themselves, so nobody is left
   turning. No three.js here.
   ------------------------------------------------------------------ */

/** Not a word for this long: let go of the controls (ms) */
const quiet = 700;
/** How fast the controls follow the phone: 90% of the way in about an eighth of a second */
const follow = 18;
/** Less than this is a hand holding still */
const slack = 0.03;
/** How far any control has to go to take over from the autopilot (tilting: a real lean) */
const grab = { tilt: 0.7, thumb: 0.25 };

const level = { x: 0, y: 0, throttle: 0, lift: 0 };
type Axis = keyof typeof level;
const axes = Object.keys(level) as Axis[];

const now = { ...level };
let target: Stick | null = null;
let heardAt = -Infinity;
/** Which of the shared inputs the phone was last moving, so it lets go of only its own */
let thrusting = false;
let lifting = false;
let boosting = false;
let steering = false;

/** The newest controls from the phone. One that arrives after a newer one is old news */
export function receiveStick(stick: Stick) {
  if (target && stick.n <= target.n) return;
  target = stick;
  heardAt = performance.now();
}

/** Another phone, or none: its count starts over */
export function releaseStick() {
  target = null;
  heardAt = -Infinity;
}

/** Moves the controls one frame on. Called by ExploreControls before it reads them */
export function stepPhoneStick(dt: number) {
  const stick = target && performance.now() - heardAt < quiet ? target : null;
  const held = stick ?? level;
  if (!target && !steering && !thrusting && !lifting && !boosting) return;
  const ease = 1 - Math.exp(-follow * dt);
  for (const axis of axes) now[axis] += (held[axis] - now[axis]) * ease;

  if (worldStore.autopilot && !worldStore.docking) {
    const lean = Math.max(Math.abs(now.x), Math.abs(now.y));
    const thumb = Math.max(Math.abs(now.throttle), Math.abs(now.lift));
    if (lean > grab.tilt || thumb > grab.thumb) setAutopilot('');
  }
  // A phone is never quite level: it must not fight the autopilot, or nudge it off
  const live = !worldStore.autopilot && !worldStore.docking;

  const steer = live && Math.max(Math.abs(now.x), Math.abs(now.y)) > slack;
  if (steer || steering) {
    exploreInput.stickX = steer ? now.x : 0;
    exploreInput.stickY = steer ? now.y : 0;
  }
  steering = steer;

  const thrust = live && Math.abs(now.throttle) > slack;
  if (thrust || thrusting) exploreInput.forward = thrust ? now.throttle : 0;
  thrusting = thrust;

  const lift = live && Math.abs(now.lift) > slack;
  if (lift || lifting) exploreInput.lift = lift ? now.lift : 0;
  lifting = lift;

  const boost = live && !!stick?.boost;
  if (boost !== boosting) exploreInput.boost = boost;
  boosting = boost;
}
