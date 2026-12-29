import { roleStops } from './tower';
import { worldMode } from './worldMode';
import { worldStore } from './worldStore';

import type { StationKey } from './routes';
import type { TourFocus, TourStop } from './worldMode';

/* ------------------------------------------------------------------
   Points the world at what a made-to-measure tour's stop is about: a
   project's screen, a role on the tower, a skill in the rings. It says so
   the way the pages do, through worldStore, as the pages that usually
   would are not on screen. CameraRig steps it, every frame. No three.js.
   ------------------------------------------------------------------ */

/** Seconds from one screen (or role) to another at the same station: to set off and settle, and each one passed */
const glide = { base: 1.2, each: 0.8 };

const aim = {
  stop: null as TourStop | null,
  /** The fractional index on the way from one screen or role to another */
  from: 0,
  to: 0,
  elapsed: 0,
  span: 0,
  arrived: false,
};

const indexOf = (focus?: TourFocus) =>
  focus?.on === 'project' || focus?.on === 'role' ? focus.index : 0;

/** Where it is now between the two */
function at() {
  const t = aim.span ? Math.min(aim.elapsed / aim.span, 1) : 1;
  return aim.from + (aim.to - aim.from) * t * t * (3 - 2 * t);
}

/** The curve settleFocus eases by */
const settling = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * The projects ride rests on each screen on its way past (settleFocus in
 * stations.ts), which suits a scrolling page. A tour rides straight
 * through, so this asks for the focus that settles to `index`
 */
function throughRests(index: number) {
  const whole = Math.floor(index);
  let [low, high] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (settling(middle) < index - whole) low = middle;
    else high = middle;
  }
  return index === whole ? index : whole + 0.2 + 0.6 * high;
}

function point() {
  const focus = aim.stop?.focus;
  if (focus?.on === 'project') {
    // Beside the caption, as on a project's own page
    worldStore.projectAside = true;
    worldStore.projectFocus = throughRests(at());
  }
  if (focus?.on === 'role') {
    worldStore.roleFocus = at();
  }
  worldStore.skillHover = focus?.on === 'skill' ? focus.name : '';
  worldStore.skillCategory = focus?.on === 'skill' ? focus.category : '';
  // The about page's one companion pose is the recommendations'
  const quoted = focus?.on === 'recommendations';
  worldStore.sectionFocus = quoted ? 0.5 : -1;
  worldStore.sectionCount = quoted ? 1 : 0;
}

/** Hands everything back as a page without any of it leaves it */
function letGo() {
  worldStore.projectAside = false;
  worldStore.projectFocus = -1;
  worldStore.roleFocus = -1;
  worldStore.roleStops = [];
  worldStore.skillHover = '';
  worldStore.skillCategory = '';
  worldStore.sectionFocus = -1;
  worldStore.sectionCount = 0;
}

// As the mode changes, not on the next frame: the page a tour ends on may be
// about to say where it is itself, and drawn on demand that frame can be a while
worldMode.subscribe(() => {
  const { mode, route, tourStop } = worldMode.get();
  const next = mode === 'tour' && route ? route[tourStop] : null;
  const last = aim.stop;
  if (next === last) return;
  const now = at();
  const here = !!next && last?.station === next.station && last.focus?.on === next.focus?.on;
  aim.to = indexOf(next?.focus);
  // Coming from another station it is there before the camera is
  aim.from = here ? now : aim.to;
  aim.span =
    here && aim.from !== aim.to ? glide.base + glide.each * Math.abs(aim.to - aim.from) : 0;
  aim.elapsed = 0;
  aim.arrived = false;
  aim.stop = next;
  if (next?.focus?.on === 'role') worldStore.roleStops = roleStops(next.focus.companies);
  if (next) point();
  else letGo();
});

/** Moves on towards the stop; `still` cuts (reduced motion) */
export function stepTour(dt: number, still: boolean) {
  if (!aim.stop) return;
  aim.elapsed = still ? aim.span : aim.elapsed + dt;
  point();
}

const listeners = new Set<() => void>();

/** A made-to-measure tour's camera has come to rest at its stop */
export function onTourArrival(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** CameraRig, once a frame: where the camera is, and whether it is on its way */
export function restTour(station: StationKey, flying: boolean) {
  if (!aim.stop || aim.arrived || flying) return;
  if (aim.stop.station !== station || aim.elapsed < aim.span) return;
  aim.arrived = true;
  listeners.forEach((listener) => listener());
}
