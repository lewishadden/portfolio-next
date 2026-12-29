import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';

import { viewParam } from './photo';

/* ------------------------------------------------------------------
   The opening shot, once on a full load of the home page. It begins
   inside the astronaut's laptop, whose screen shows this very page, so
   the first frame looks like the page already settled. Then it pulls out:
   back from the screen, over the astronaut's shoulder and away, while
   they notice the visitor, turn round in their seat and wave. It lands
   exactly on the home page's own framing.

   The page's copy is on screen the whole time and nothing waits for the
   shot. Scrolling, a key or a click hurries it to the end.
   ------------------------------------------------------------------ */

/** Seconds, start to finish */
const duration = 5.2;
/** How much faster it runs once the visitor wants to get on */
const hurry = 5;

/** Where the laptop's screen is and how it is turned, asked for as the shot begins */
export interface Anchor {
  position: Vector3;
  /** Out of the screen, towards the astronaut */
  normal: Vector3;
  up: Vector3;
  width: number;
  height: number;
}

type FindAnchor = () => Anchor | null;
let findAnchor: FindAnchor = () => null;

/** The home station says where its laptop is */
export function offerAnchor(find: FindAnchor) {
  findAnchor = find;
  return () => {
    if (findAnchor === find) findAnchor = () => null;
  };
}

/**
 * Whether this page load should open with the shot: the home page, from the
 * top, with the world loading for the first time in a while (ThemeScript
 * marks that; a quick return visit starts settled)
 */
export function openingWanted() {
  if (typeof document === 'undefined') return false;
  return (
    'boot' in document.documentElement.dataset &&
    window.location.pathname === '/' &&
    // A shared view opens on that view instead
    !new URLSearchParams(window.location.search).has(viewParam) &&
    window.scrollY < 40 &&
    motionOk()
  );
}

/** Read every frame by the home station: -1 when the shot isn't playing, else 0..1 */
export const opening = { progress: -1 };

interface Shot {
  path: CatmullRomCurve3;
  /** The screen's middle: what the camera watches as it leaves */
  from: Vector3;
  elapsed: number;
  hurried: boolean;
}

const motionOk = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let shot: Shot | null = null;
const side = new Vector3();

const at = (anchor: Anchor, out: number, across: number, rise: number) =>
  anchor.position
    .clone()
    .addScaledVector(anchor.normal, out)
    .addScaledVector(side, across)
    .addScaledVector(anchor.up, rise);

const wantsToGetOn = () => {
  if (shot) shot.hurried = true;
};
const signs = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;

/**
 * Sets the shot up from the laptop's screen to `end`, the page's own camera
 * position. False when there is no laptop to start from
 */
export function startOpening(end: Vector3, fov: number, aspect: number) {
  const anchor = findAnchor();
  if (!anchor) return false;
  // Past their left shoulder: the side the page's own framing sits on
  side.crossVectors(anchor.normal, anchor.up).normalize();
  // Close enough that the screen covers the whole view
  const tan = Math.tan(MathUtils.degToRad(fov / 2));
  const close = Math.min(anchor.height / 2 / tan, anchor.width / 2 / (tan * aspect)) * 0.97;
  shot = {
    path: new CatmullRomCurve3(
      [
        at(anchor, close, 0, 0),
        at(anchor, close + 0.35, 0.16, 0.05),
        // Past the helmet and the corner of the backpack, over the shoulder
        at(anchor, 1.9, 1.15, 0.42),
        at(anchor, 4, 1.7, 0.75),
        end.clone(),
      ],
      false,
      'centripetal'
    ),
    from: anchor.position.clone(),
    elapsed: 0,
    hurried: false,
  };
  opening.progress = 0;
  for (const sign of signs) window.addEventListener(sign, wantsToGetOn, { passive: true });
  return true;
}

export function stopOpening() {
  shot = null;
  opening.progress = -1;
  for (const sign of signs) window.removeEventListener(sign, wantsToGetOn);
}

/** Holds a moment on the page-in-the-screen, leaves gently, lands gently */
function travel(s: number) {
  const t = MathUtils.clamp((s - 0.09) / 0.91, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

const eye = new Vector3();

/**
 * Moves the shot on and writes the camera's position and the point it looks
 * at, converging on the page's live framing. Returns false once it is over
 */
export function stepOpening(
  dt: number,
  end: Vector3,
  look: Vector3,
  position: Vector3,
  aim: Vector3
) {
  if (!shot) return false;
  shot.elapsed += dt * (shot.hurried ? hurry : 1);
  const s = Math.min(shot.elapsed / duration, 1);
  opening.progress = s;
  const along = travel(s);
  shot.path.getPoint(MathUtils.clamp(along, 0, 1), eye);
  // The page's framing drifts with the pointer: land on where it is now
  const settle = MathUtils.smoothstep(along, 0.55, 1);
  position.copy(eye).addScaledVector(eye.subVectors(end, shot.path.points[4]), settle);
  aim.lerpVectors(shot.from, look, MathUtils.smoothstep(along, 0.18, 0.9));
  if (s >= 1) stopOpening();
  return s < 1;
}

/** How far round the astronaut has turned to face the visitor: 0 back to camera, 1 facing */
export const turnRound = (s: number) => {
  const t = MathUtils.clamp((s - 0.42) / 0.42, 0, 1);
  return t * t * (3 - 2 * t);
};
