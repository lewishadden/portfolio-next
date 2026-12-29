import { worldStore } from './worldStore';

/* ------------------------------------------------------------------
   The experience station's shape: a tower with a module for every role,
   newest at the top, and the shots the camera takes of it. Plain numbers,
   no three.js: the page measures itself against the same heights.
   ------------------------------------------------------------------ */

/** From one role's module to the next with the same employer: docked end to end */
const floor = 4.3;
/** Between employers: a stretch of bare mast shows */
const gap = 6.1;

/** Station-local height of every role's module, from the newest down */
export function roleStops(companies: string[]) {
  let y = 0;
  return companies.map((company, i) => {
    if (i > 0) y -= company === companies[i - 1] ? floor : gap;
    return y;
  });
}

/** What the camera looks at on the tower's axis, from how far, how far above it (radians) and round it */
export interface TowerShot {
  y: number;
  distance: number;
  pitch: number;
  yaw: number;
}

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number, from = 0, to = 1) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

function blend(shot: TowerShot, to: TowerShot, t: number) {
  shot.y = mix(shot.y, to.y, t);
  shot.distance = mix(shot.distance, to.distance, t);
  shot.pitch = mix(shot.pitch, to.pitch, t);
  shot.yaw = mix(shot.yaw, to.yaw, t);
}

/** Holds on each role: the middle of the way to the next carries the move */
function settled(focus: number) {
  const whole = Math.floor(focus);
  return whole + smooth(focus - whole, 0.14, 0.86);
}

/** Height at a fractional role index */
function heightAt(focus: number, stops: number[]) {
  const at = clamp(focus, 0, stops.length - 1);
  const i = Math.min(Math.floor(at), stops.length - 2);
  return i < 0 ? (stops[0] ?? 0) : mix(stops[i], stops[i + 1], at - i);
}

/** The fractional role index at a height */
function focusAt(y: number, stops: number[]) {
  if (y >= stops[0]) return 0;
  for (let i = 1; i < stops.length; i++)
    if (y >= stops[i]) return i - (y - stops[i]) / (stops[i - 1] - stops[i]);
  return stops.length - 1;
}

/* TEMP tuning hook, not for merging */
type Tune = Partial<Record<'overview' | 'foot' | 'ladder' | 'reading', Partial<TowerShot>>>;
const tuned = (name: keyof Tune, shot: TowerShot): TowerShot => {
  const by = (globalThis as { __tower?: Tune }).__tower?.[name];
  return by ? { ...shot, ...by, y: shot.y + (by.y ?? 0) } : shot;
};

/** The top of the page: from above, down the tower's whole length */
const overview = (top: number): TowerShot =>
  tuned('overview', { y: top - 2.6, distance: 14.5, pitch: 0.36, yaw: -0.3 });
/** Its foot, looking up: where the climb starts, and the page ends */
const fromTheFoot = (foot: number): TowerShot =>
  tuned('foot', { y: foot + 5.2, distance: 13.5, pitch: -0.42, yaw: 0.34 });
/** All the levels of the employer with the longest run of roles, seen from its top one */
const ladder = (stops: number[]): TowerShot => {
  const last = stops.length - 1;
  let first = last;
  while (first > 0 && stops[first - 1] - stops[first] < floor + 0.1) first -= 1;
  return tuned('ladder', {
    y: mix(stops[first], stops[last], 0.42),
    distance: 21,
    pitch: 0.26,
    yaw: -0.36,
  });
};

/** Reading a role: level with its module, a little further round the tower each time */
const reading = (focus: number, stops: number[]): TowerShot => {
  const at = settled(clamp(focus, 0, stops.length - 1));
  return tuned('reading', {
    y: heightAt(at, stops),
    distance: 10.2,
    pitch: 0.09 - 0.05 * at,
    yaw: -0.16 + 0.34 * Math.sin(at * 0.85),
  });
};

/** The replayed climb, `t` from 0 at the foot to 1 at the top */
function climbing(t: number, stops: number[]): TowerShot {
  const foot = fromTheFoot(stops[stops.length - 1]);
  const top = overview(stops[0]);
  return {
    y: mix(foot.y, top.y, t),
    distance: 11.4 + 2.1 * (1 - smooth(t, 0, 0.2)) + 3.1 * smooth(t, 0.8, 1),
    pitch: mix(foot.pitch, 0, smooth(t, 0, 0.45)) + top.pitch * smooth(t, 0.62, 1),
    // Swings from one side of the tower to the other on the way up
    yaw: mix(foot.yaw, top.yaw, smooth(t)),
  };
}

/** Which role the replayed climb is passing at `t` */
export function climbRole(t: number, stops: number[]) {
  return Math.round(focusAt(climbing(t, stops).y + 0.4, stops));
}

/**
 * Where the page has the camera: following worldStore's role readings,
 * riding the replayed climb, or, with no page to follow (the tour, a flight
 * in), on the opening shot
 */
function wanted(): TowerShot {
  const { roleStops: stops, roleFocus, roleLadder, climb } = worldStore;
  if (!stops.length) return overview(0);
  if (climb >= 0) return climbing(climb, stops);
  if (roleFocus <= -0.99) return overview(stops[0]);
  const last = stops.length - 1;
  const shot = reading(roleFocus, stops);
  if (roleLadder > 0) blend(shot, ladder(stops), smooth(roleLadder));
  if (roleFocus < 0) blend(shot, overview(stops[0]), smooth(-roleFocus / 0.6));
  if (roleFocus > last) blend(shot, fromTheFoot(stops[last]), smooth((roleFocus - last) / 0.4));
  return shot;
}

/**
 * The most each part of a shot changes in a second (units, radians). A page
 * can jump its whole length at once (the End key, a click on a module); the
 * camera passes down the tower instead of being thrown at it
 */
const pace: TowerShot = { y: 30, distance: 9, pitch: 0.55, yaw: 0.6 };
/** Seconds it takes to come up to that and off it */
const settle = 0.16;
const parts = ['y', 'distance', 'pitch', 'yaw'] as const;

const shown = overview(0);
const drift: TowerShot = { y: 0, distance: 0, pitch: 0, yaw: 0 };

/**
 * Moves the shot towards what the page wants (CameraRig, once a frame), or
 * puts it there `at once`: with reduced motion, and while the camera is
 * elsewhere or flying in
 */
export function stepTower(dt: number, atOnce: boolean) {
  const to = wanted();
  for (const part of parts) {
    if (atOnce || dt <= 0) {
      shown[part] = to[part];
      drift[part] = 0;
      continue;
    }
    // A critically damped spring, never asked to close more than its pace allows
    const rate = 2 / settle;
    const x = rate * dt;
    const fade = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const reach = pace[part] * settle;
    const gap = clamp(shown[part] - to[part], -reach, reach);
    const goal = shown[part] - gap;
    const push = (drift[part] + rate * gap) * dt;
    drift[part] = (drift[part] - rate * push) * fade;
    shown[part] = goal + (gap + push) * fade;
  }
}

/** The shot the camera is taking of the tower */
export const towerShot = () => shown;

/** How brightly each role's module is lit, 0..1: the one being read, or passed by the climb */
export function roleLight(index: number, companies: string[]) {
  const { roleStops: stops, roleFocus, roleLadder, climb } = worldStore;
  if (climb >= 0) {
    const { y } = shown;
    return smooth(Math.abs(y + 0.4 - (stops[index] ?? 0)), 4.2, 1.6);
  }
  // Seen from outside the page, or as a whole: everyone is at work
  if (roleFocus <= -0.99) return 1;
  const last = companies.length - 1;
  const focus = clamp(roleFocus, 0, last);
  let light = smooth(Math.abs(index - settled(focus)), 0.75, 0.2);
  if (roleFocus < 0) light = mix(light, 1, smooth(-roleFocus / 0.6));
  if (roleFocus > last) light = mix(light, 1, smooth((roleFocus - last) / 0.4));
  if (companies[index] === companies[last]) light = Math.max(light, smooth(roleLadder));
  return light;
}
