import { MathUtils, Vector3 } from 'three';

import type { StationKey } from './routes';
import { liveScreen } from './liveScreen';
import { isWideViewport } from './viewport';
import { towerShot } from './tower';
import { worldStore } from './worldStore';

export { heroUrl, stationForPath, stationKeys, stationPositions } from './routes';
export type { StationKey } from './routes';

/** Height of each station's beacon (and the HUD's waypoint for it) above its centre */
const beaconHeights: Partial<Record<StationKey, number>> = { experience: 8, skills: 5 };
export const beaconHeight = (key: StationKey) => beaconHeights[key] ?? 3.6;

/** The projects helix: screens on a spiral down the station's spine */
export const helix = { radius: 5.4, turn: 0.78, rise: 1.05, top: 2.4, screens: 16 } as const;
export const helixScreenY = (i: number) => helix.top - i * helix.rise;
/** A project page sits the screen beside its copy, this much further back than the ride */
const asideDistance = 2.2;
/** Whether the camera sits a project page's screen beside its copy (a live site brings it to the middle) */
export const screenAside = () => worldStore.projectAside && liveScreen.index < 0;
/**
 * Before the ride: the camera holds back on the whole yard (eye height and
 * distance, the framed point's height, and how far right of the page head
 * it sits on wide layouts)
 */
const overview = { height: 1.6, distance: 16, lookY: -0.8, room: 4.6 };

/**
 * How far the projects camera is from its ride down the helix: 1 holds it
 * back on the whole yard. Off the projects page (touring past, or flying in
 * before the page has mounted) it holds back too; a project page never does.
 */
export function projectIntro() {
  if (worldStore.projectAside || liveScreen.index >= 0) return 0;
  if (worldStore.projectFocus < 0) return 1;
  return MathUtils.smoothstep(worldStore.projectIntro, 0, 1);
}

/**
 * The projects page runs through its projects as a fractional index; this
 * settles it on each one: the middle 60% of the way from one screen to the
 * next carries the move, the rest holds still on the nearer screen
 */
export function settleFocus(focus: number) {
  const whole = Math.floor(focus);
  const x = MathUtils.clamp((focus - whole - 0.2) / 0.6, 0, 1);
  return whole + x * x * x * (x * (x * 6 - 15) + 10);
}

export { isWideViewport };

/** Vertical field of view of the settled camera, in degrees (flights widen it) */
export const baseFov = 42;
const tanHalfFov = Math.tan((baseFov * Math.PI) / 360);

/**
 * How the camera shoots each station: the eye's height and distance from the
 * framed point, and the box that has to stay in shot on narrow layouts
 * (half-width, half-height and its centre's height above the framed point).
 */
interface Shot {
  height: number;
  distance: number;
  halfWidth: number;
  halfHeight: number;
  offsetY: number;
}

const shots: Record<StationKey, Shot> = {
  // Astronaut inside the portal ring
  home: { height: 0.2, distance: 11, halfWidth: 2.6, halfHeight: 2.3, offsetY: 0 },
  // Helmet and its data rings
  about: { height: 0.3, distance: 11, halfWidth: 3, halfHeight: 1.7, offsetY: 0.3 },
  // One of the tower's modules (its shots set their own height: tower.ts)
  experience: { height: 0, distance: 10.2, halfWidth: 1.7, halfHeight: 2.2, offsetY: 0 },
  // The project screen in front of the camera, centred and close
  projects: { height: 0.15, distance: 4.3, halfWidth: 1.45, halfHeight: 0.9, offsetY: 0 },
  // Planet and its ring (the skill orbits wrap around off-screen)
  skills: { height: 0.4, distance: 12.5, halfWidth: 3.9, halfHeight: 2.1, offsetY: 0 },
  // The Earth, with the comms array and the courier in front of it
  contact: { height: 0.4, distance: 12.5, halfWidth: 2.75, halfHeight: 3.05, offsetY: 0.85 },
  lost: { height: 0, distance: 10, halfWidth: 2.2, halfHeight: 1.9, offsetY: 0 },
};

/**
 * Narrow layouts stack the copy under a stage slot (.hero__stage /
 * .page-head__stage): it starts just under the header and is about a third
 * of the screen tall. Keep these in step with those rules.
 */
const slotTop = 84;
const slotHeight = (height: number) => Math.min(Math.max(height * 0.32, 176), 320);
/** Share of the screen width a station may fill on narrow layouts */
const narrowFill = 0.92;

export interface Framing {
  /** How far the camera pulls back from the station's usual distance */
  zoom: number;
  /** How far the camera drops so the station rises into the stage slot */
  lift: number;
}

/**
 * Wide layouts frame every station as designed. Narrow ones pull the camera
 * back until the station fits the screen width and the stage slot, then drop
 * it so the station sits in that slot instead of spilling off the edges.
 */
export function stationFraming(
  key: StationKey,
  width: number,
  height: number,
  out: Framing = { zoom: 1, lift: 0 }
) {
  if (isWideViewport(width, height)) {
    out.zoom = 1;
    out.lift = 0;
    return out;
  }
  const shot = shots[key];
  const slot = slotHeight(height);
  const aspect = width / Math.max(height, 1);
  const distance = Math.max(
    shot.distance,
    shot.halfWidth / (narrowFill * tanHalfFov * aspect),
    shot.halfHeight / ((slot / height) * tanHalfFov)
  );
  // Slot centre in normalised device coordinates (1 = top of the screen)
  const slotCentre = 1 - (2 * (slotTop + slot / 2)) / height;
  out.zoom = distance / shot.distance;
  out.lift = slotCentre * distance * tanHalfFov - shot.offsetY;
  return out;
}

const framing: Framing = { zoom: 1, lift: 0 };

/** How far the camera is from the project screen in front: riding the helix, or on a project's page */
export function frontScreenDistance(width: number, height: number) {
  const back = screenAside() ? asideDistance : 1;
  return shots.projects.distance * back * stationFraming('projects', width, height, framing).zoom;
}

/** Eye height over eye distance in front of a project screen: the slope it is seen down */
export const frontScreenSlope = shots.projects.height / shots.projects.distance;

const right = new Vector3();
const up = new Vector3(0, 1, 0);
const forward = new Vector3();
const overviewEye = new Vector3();
const overviewLook = new Vector3();
const companionEye = new Vector3();
const companionLook = new Vector3();

/**
 * Long pages keep their station in view as they are read (wide layouts:
 * the copy stays in one column and the veil keeps it legible). Past the
 * hero the camera pulls back and swings round the station as each section
 * ([data-world-section], worldStore.sectionFocus) reaches the reading line,
 * so the station stays beside the copy as a backdrop instead of scrolling
 * away. Each pose: the swing round the station (radians), how far back
 * (times the usual distance) and how high the eye is, the framed point,
 * and the extra push to the right. The home page's last pose looks out
 * past the hub along the line of stations its cards lead to.
 */
interface Companion {
  swing: number;
  back: number;
  rise: number;
  look: [number, number, number];
  room: number;
}

/**
 * The home page's film: where its three screens stand (station-local) and
 * which way they face. Each is further to the left than the last, so the one
 * being left slides out to the right, clear of the copy
 */
export const filmScreens: { at: [number, number, number]; yaw: number }[] = [
  { at: [-15, 1, -3], yaw: 0.16 },
  { at: [-10, 6, -36], yaw: -0.1 },
  { at: [-45, 2.5, -31], yaw: 0.1 },
];
/** Times the size of the projects yard's screens */
export const filmScale = 2.35;

/** In front of a film screen: it fills the right half of the view */
const filmShot = ({ at, yaw }: (typeof filmScreens)[number]): Companion => ({
  swing: yaw,
  back: 0.72,
  rise: 0,
  look: at,
  room: -1.55,
});

const companions: Partial<Record<StationKey, Companion[]>> = {
  home: [
    ...filmScreens.map(filmShot),
    // The figures: back at the station, from above
    { swing: 0.42, back: 1.75, rise: 2.2, look: [0, 0.3, 0], room: 1.2 },
    // The other pages: out past the hub, along the line of stations
    { swing: 0.13, back: 5.5, rise: 5.8, look: [-6, -2, -46], room: 0.4 },
  ],
  // Its story runs down the right-hand column, so the station waits for the recommendations
  about: [{ swing: 0.5, back: 1.9, rise: 1.6, look: [0, 0.3, 0], room: 2.4 }],
  // The Earth keeps its size beside the form, and turns a little as the page moves on
  contact: [{ swing: 0.08, back: 1.07, rise: 0.4, look: [0.5, 0.35, -0.6], room: 0.25 }],
};

/**
 * The last shot of a page, as its closing view fills the frame
 * (worldStore.closing): the whole station, from further off, beside the line
 * that ends the page. The tower has its own (tower.ts), and the projects yard's
 * is worked out from where the ride ends; the skills page ends among the rings
 */
const finales: Partial<Record<StationKey, Companion>> = {
  home: { swing: -0.5, back: 2.3, rise: 2.6, look: [0, 0.4, 0], room: 3 },
  // (from the side that puts the habitat behind the astronaut, not behind the line)
  about: { swing: 0.95, back: 1.6, rise: 0.6, look: [0, 0.2, 0], room: 1.4 },
  contact: { swing: -0.12, back: 1.2, rise: 0.3, look: [0, 0, 0], room: 0.6 },
};

/** How far into its closing shot the page is, 0..1 */
const closingShot = () => MathUtils.smoothstep(worldStore.closing, 0.12, 0.95);

/** How far the page has moved the camera into each companion pose, 0..1 */
function companionWeights(count: number, out: number[]) {
  const focus = worldStore.sectionCount > 0 ? worldStore.sectionFocus : -1;
  for (let i = 0; i < count; i++)
    out[i] = MathUtils.smoothstep(focus, i === 0 ? -0.7 : i - 0.3, i === 0 ? 0.2 : i + 0.3);
  return out;
}
const weights: number[] = [];

/**
 * Camera pose inside a station, in station-local space.
 * `progress` is page scroll 0..1, `screens` is viewport-heights scrolled,
 * `width` / `height` the canvas size in CSS pixels. Writes into `pos` / `look`.
 */
export function stationCamera(
  key: StationKey,
  progress: number,
  screens: number,
  width: number,
  height: number,
  pos: Vector3,
  look: Vector3
) {
  const { zoom, lift } = stationFraming(key, width, height, framing);
  const { height: eyeY, distance } = shots[key];

  /** How much further off than usual this shot is taken from: what frames it scales with that */
  let reach = 1;

  // `look` is the framed point; `pos` starts as the eye's offset from it.
  // Scroll-follow speeds scale with the zoom so the station still leaves the
  // screen at the same pace; stations the camera travels through do not.
  switch (key) {
    case 'home':
      look.set(0, -screens * 4.2 * zoom, 0);
      pos.set(0, eyeY, distance + screens * 1.8);
      break;
    case 'about':
      look.set(0, -screens * 5.2 * zoom, 0);
      pos.set(0, eyeY, distance);
      break;
    case 'experience': {
      // Beside the module of the role being read, or wherever else on the tower the page is
      const shot = towerShot();
      const flat = Math.cos(shot.pitch) * shot.distance;
      look.set(0, shot.y, 0);
      pos.set(
        Math.sin(shot.yaw) * flat,
        Math.sin(shot.pitch) * shot.distance,
        Math.cos(shot.yaw) * flat
      );
      reach = shot.distance / distance;
      break;
    }
    case 'projects': {
      // Ride the helix: the camera orbits down the spiral to face the project
      // the page has scrolled to (worldStore.projectFocus), screen centred.
      // A project page sits the screen beside its copy instead, further back
      const focus = settleFocus(MathUtils.clamp(worldStore.projectFocus, 0, helix.screens - 1));
      const angle = focus * helix.turn;
      const back = screenAside() ? asideDistance : 1;
      // Past the last project it descends with the page, a viewport height
      // of drop per viewport height scrolled at the screen's distance, so the
      // last screen scrolls away with its copy rather than under the footer
      const drop = screenAside() ? 0 : worldStore.projectTail * 2 * distance * zoom * tanHalfFov;
      look.set(
        Math.sin(angle) * helix.radius,
        helixScreenY(focus) - drop,
        Math.cos(angle) * helix.radius
      );
      pos.set(Math.sin(angle) * distance * back, eyeY, Math.cos(angle) * distance * back);
      // At the top of the page it holds back on the whole yard, and comes in
      // to the first screen as the page scrolls to it
      const intro = projectIntro();
      if (intro > 0) {
        look.lerp(overviewLook.set(0, overview.lookY, 0), intro);
        pos.lerp(overviewEye.set(0, overview.height, overview.distance), intro);
      }
      break;
    }
    case 'skills': {
      // Down past the outpost, sinking through the plane of the giant's rings,
      // and round a little so the giant slides clear of the page's copy
      const angle = 0.25 * (1 - Math.exp(-screens * 1.6));
      look.set(0, -screens * 2.1 * zoom, 0);
      pos.set(Math.sin(angle) * distance, eyeY, Math.cos(angle) * distance);
      break;
    }
    case 'contact': {
      // A message sending (and the launch after it) holds the globe in view
      const held = worldStore.transmitting || performance.now() < worldStore.showcaseUntil;
      // Stacked, the Earth leaves with the page: it would be behind the copy otherwise
      const pace = isWideViewport(width, height) ? 3.4 : 2 * distance * tanHalfFov;
      look.set(0, -(held ? 0 : screens) * pace * zoom, 0);
      pos.set(0, eyeY, distance);
      break;
    }
    default:
      look.set(0, 0, 0);
      pos.set(0, eyeY, distance);
  }

  // Long pages on wide layouts: into the companion poses as they are read
  // (not while the contact page holds the globe for a launch)
  const wide = isWideViewport(width, height);
  const poses = wide ? companions[key] : undefined;
  const showcase =
    key === 'contact' && (worldStore.transmitting || performance.now() < worldStore.showcaseUntil);
  let room = 0;
  const moveTo = (pose: Companion, weight: number) => {
    if (weight <= 0) return;
    companionLook.fromArray(pose.look);
    companionEye.set(
      Math.sin(pose.swing) * distance * pose.back,
      eyeY + pose.rise,
      Math.cos(pose.swing) * distance * pose.back
    );
    look.lerp(companionLook, weight);
    pos.lerp(companionEye, weight);
    room = MathUtils.lerp(room, pose.room, weight);
  };
  if (poses && !showcase) {
    companionWeights(poses.length, weights);
    poses.forEach((pose, i) => moveTo(pose, weights[i]));
  }
  const finale = wide && !showcase ? closingShot() : 0;
  if (finale > 0) {
    const pose = finales[key];
    if (pose) moveTo(pose, finale);
    if (key === 'projects') {
      // Straight back from the last screen, until the foot of the yard is in the frame
      look.lerp(companionLook.set(0, helixScreenY(helix.screens - 1) + 2.6, 0), finale);
      pos.multiplyScalar(1 + (overview.distance / pos.length() - 1) * finale);
      room = 1.9 * finale;
    }
  }
  pos.multiplyScalar(zoom).add(look);

  // Frame the station: object to the right of the copy on wide screens,
  // above the copy on narrow ones. Shift along the camera's own axes.
  forward.subVectors(look, pos).normalize();
  right.crossVectors(forward, up).normalize();
  // The skills constellation is wider than the other stations: give it more
  // room. On the projects page the screen is centred, with its copy around it
  const centred = key === 'projects' && !screenAside();
  const intro = centred ? Math.max(projectIntro(), finale) : 0;
  const roomy =
    (key === 'skills' ? 4.4 : key === 'home' ? 3.75 : centred ? overview.room * intro : 3.3) + room;
  const shiftX = wide ? roomy * reach : 0;
  // The replayed climb has the whole of a phone's screen: the page is out of the way
  const drop = (key === 'experience' && worldStore.climb >= 0 ? lift * 0.4 : lift) * reach;
  pos.addScaledVector(right, -shiftX).addScaledVector(up, -drop);
  look.addScaledVector(right, -shiftX).addScaledVector(up, -drop);
  // Centred in the space below the header, not the whole viewport
  if (centred && wide) {
    pos.addScaledVector(up, 0.19 * (1 - intro));
    look.addScaledVector(up, 0.19 * (1 - intro));
  }
}
