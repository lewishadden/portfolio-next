'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { easing } from 'maath';
import { Group, MathUtils, Object3D, Quaternion, Vector3 } from 'three';

import { liveScreen, liveSiteRect, onLiveScreen, publishFrontScreen } from '../liveScreen';
import { Mast } from '../Mast';
import { NavLights } from '../parts';
import { spawnPing } from '../Pings';
import { StationScope, stationPower } from '../power';
import { createScreenDrive, ProjectScreen, screenSize } from '../ProjectScreen';
import { RobotArms, useArmRig } from '../RobotArms';
import { maxSharpWidth, shotWidth } from '../screenShots';
import { stationInRange, useLite } from '../stationHooks';
import {
  baseFov,
  frontScreenDistance,
  frontScreenSlope,
  helix,
  helixScreenY,
  projectIntro,
  settleFocus,
  stationPositions,
} from '../stations';
import { StationHull } from '../StationHull';
import { navigateTo, worldStore } from '../worldStore';

import type { PerspectiveCamera } from 'three';
import type { NavLight } from '../parts';
import type { ScreenDrive } from '../ProjectScreen';
import type { ArmRig } from '../RobotArms';
import type { WorldContent } from '../types';
import type { WorldTheme } from '../utils';

/** How much bigger the screen in front looks: the camera's framing box (stations.ts) is sized to it */
const focusScale = 1.4;
/**
 * It gets there by coming closer, on its arm. This is as far as an arm holds
 * one out on the ride (world units); where that is not enough (phones frame
 * it from further back) the screen makes up the rest in size
 */
const armReach = 1.35;
/** How far a screen leans out when it is pointed at */
const hoverReach = 0.4;
/** The arm settles like a machine with some weight on the end: a touch past, and back */
const spring = { stiffness: 62, damping: 12.2 };
/** Seconds the screen takes to come up to the camera for its live site */
const liveTime = 0.3;

/** Sharp copies are made this much wider than the screen: small text on a page survives being resampled */
const oversample = 1.25;

/** The mast runs from below the last screen to above the first */
const mast = { bottom: -14.6, top: 5.6 };
/** The hub's half-height on the mast, which the arms' collars keep clear of */
const hubReach = 1.72;
const collarGap = 0.3;

const spineLights: NavLight[] = [
  { position: [0, mast.top + 0.12, 0], kind: 'white' },
  { position: [0, mast.bottom - 0.12, 0], kind: 'white', phase: 0.7 },
  { position: [0.3, 3.6, 0.3], kind: 'red' },
  { position: [-0.3, -4.6, 0.3], kind: 'green' },
  { position: [0.3, -9.1, -0.3], kind: 'red' },
];

/** Shortest signed angle from `a` to `b` */
const angleDelta = (a: number, b: number) =>
  MathUtils.euclideanModulo(b - a + Math.PI, Math.PI * 2) - Math.PI;

/**
 * Where each arm's collar sits on the mast: a little above its screen, but
 * never inside the hub, and never through the next one
 */
function collarHeights(count: number) {
  const heights = Array.from({ length: count }, (_, i) => helixScreenY(i) + 0.3);
  const above = heights.filter((y) => y > -0.4);
  // Up from the hub's top, then down from its underside
  for (let i = above.length - 1, floor = hubReach; i >= 0; i--) {
    heights[i] = Math.max(heights[i], floor);
    floor = heights[i] + collarGap;
  }
  for (let i = above.length, ceiling = -hubReach; i < count; i++) {
    heights[i] = Math.min(heights[i], ceiling);
    ceiling = heights[i] - collarGap;
  }
  return heights;
}

/**
 * How wide a screen is on the canvas, in pixels, once it is in front (its
 * sharp copies are made that wide, so they are neither soft nor bigger than
 * needed), or 0 if the working copy is enough. Worked out from the layout
 * rather than measured, so they can load before the camera gets there
 */
function frontScreenWidth(width: number, height: number, canvasHeight: number) {
  const fov = MathUtils.degToRad(baseFov);
  const visible = 2 * frontScreenDistance(width, height) * Math.tan(fov / 2);
  const pixels = ((screenSize.width * focusScale) / visible) * canvasHeight;
  return pixels > shotWidth ? Math.min(Math.ceil(pixels * oversample), maxSharpWidth) : 0;
}

/** Opens a project: the grid's modal when on /projects, its page from anywhere else */
function openProject(slug: string) {
  const href = `/projects/${slug}`;
  if (document.querySelector('#main-content section.projects')) {
    window.history.pushState({ projectModal: true }, '', href);
  } else {
    navigateTo(href);
  }
}

/** One screen on its arm: how it is being looked at, how far out it is, and how fast it is moving */
interface Held {
  drive: ScreenDrive;
  group: Group | null;
  /** Its place on the helix, and the way it faces out from it */
  home: Vector3;
  facing: Quaternion;
  reach: number;
  speed: number;
  /** 0 on the helix .. 1 up at the camera with its live site */
  live: number;
}

const facer = new Object3D();
const outTo = new Vector3();
const camLocal = new Vector3();
const camTurn = new Quaternion();
const parentTurn = new Quaternion();
const livePlace = new Vector3();
const corner = new Vector3();
const rollBack = new Quaternion();
const zAxis = new Vector3(0, 0, 1);
const xAxis = new Vector3(1, 0, 0);

function createHeld(count: number): Held[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * helix.turn;
    facer.position.set(0, 0, 0);
    facer.lookAt(outTo.set(Math.sin(angle), frontScreenSlope, Math.cos(angle)));
    return {
      drive: createScreenDrive(),
      group: null,
      home: new Vector3(
        Math.sin(angle) * helix.radius,
        helixScreenY(i),
        Math.cos(angle) * helix.radius
      ),
      facing: facer.quaternion.clone(),
      reach: 0,
      speed: 0,
      live: 0,
    };
  });
}

/**
 * Where a live site's screen goes, in the helix's frame: square to the
 * camera, filling liveSiteRect. Written to livePlace; the turn is camTurn
 */
function placeLive(cam: PerspectiveCamera, width: number, height: number, spiral: Group) {
  const rect = liveSiteRect(width, height);
  const perPixel = screenSize.height / rect.height;
  const away = (perPixel * height) / (2 * Math.tan(MathUtils.degToRad(baseFov) / 2));
  const drop = rect.y + rect.height / 2 - height / 2;
  livePlace
    .set(0, -drop * perPixel, -away)
    .applyQuaternion(cam.quaternion)
    .add(cam.position);
  spiral.worldToLocal(livePlace);
  camTurn.copy(cam.quaternion).premultiply(spiral.getWorldQuaternion(parentTurn).invert());
}

/** A display's box on the page, in CSS pixels */
function displayRect(screen: Group, cam: PerspectiveCamera, width: number, height: number) {
  screen.updateWorldMatrix(true, false);
  cam.updateMatrixWorld();
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 4; i++) {
    corner
      .set((i % 2 ? 0.5 : -0.5) * screenSize.width, (i < 2 ? 0.5 : -0.5) * screenSize.height, 0)
      .applyMatrix4(screen.matrixWorld)
      .project(cam);
    const x = (corner.x * 0.5 + 0.5) * width;
    const y = (0.5 - corner.y * 0.5) * height;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Moves a screen on its arm for a frame: out on the ride, up to the camera for its live site */
function moveScreen(
  held: Held,
  near: number,
  live: boolean,
  distance: number,
  instant: boolean,
  dt: number
) {
  const { group } = held;
  if (!group) return;
  // How much closer it has to come to look `size` times as big
  const size = 1 + (focusScale - 1) * near;
  const wanted = Math.max(
    Math.min(distance * (1 - 1 / size), armReach),
    held.drive.hovered ? hoverReach : 0
  );
  if (instant) {
    held.reach = wanted;
    held.speed = 0;
    held.live = live ? 1 : 0;
  } else {
    held.speed += (spring.stiffness * (wanted - held.reach) - spring.damping * held.speed) * dt;
    held.reach += held.speed * dt;
    easing.damp(held, 'live', live ? 1 : 0, liveTime, dt);
    if (Math.abs((live ? 1 : 0) - held.live) < 0.0008) held.live = live ? 1 : 0;
  }
  const scale = Math.max(1, (size * (distance - Math.max(held.reach, 0))) / distance);
  // Straight at the viewer, so it grows without sliding across the view
  outTo.subVectors(camLocal, held.home).normalize();
  group.position.copy(held.home).addScaledVector(outTo, held.reach);
  group.scale.setScalar(near > 0 ? scale : 1);

  // It turns to face the viewer. In front it stays square to where the
  // viewer stands rather than following every move of the pointer, so its
  // housing shows a side; and it nods a little as the arm brings it to rest
  facer.position.copy(group.position);
  facer.lookAt(camLocal);
  group.quaternion.copy(facer.quaternion).slerp(held.facing, 0.75 * near);
  if (!instant && Math.abs(held.speed) > 1e-4) {
    group.quaternion.multiply(rollBack.setFromAxisAngle(xAxis, held.speed * 0.035));
    group.quaternion.multiply(rollBack.setFromAxisAngle(zAxis, held.speed * -0.008));
  }
  if (held.live > 0) {
    const ease = MathUtils.smootherstep(held.live, 0, 1);
    group.position.lerp(livePlace, ease);
    group.quaternion.slerp(camTurn, ease);
    group.scale.lerp(outTo.set(1, 1, 1), ease);
  }
}

function solveArms(rig: ArmRig, held: Held[], collars: number[]) {
  held.forEach(({ group }, i) => {
    if (group) rig.solve(i, collars[i], group);
  });
  rig.commit();
}

/** How far the screens round the one in front are turned down: the next up keeps some of its light */
const dimmed = { next: 0.72, rest: 1 };

/** Sets how each screen is being looked at (ScreenDrive); true if any of it changed */
function driveScreens(
  held: Held[],
  at: { front: number; ride: number; playing: number; sharp: number; live: number }
) {
  const lit = stationPower.projects.windows.value;
  let changed = false;
  held.forEach(({ drive, live: up }, i) => {
    const apart = Math.abs(i - at.front);
    const dim =
      at.live >= 0
        ? Number(i !== at.live) * dimmed.next
        : at.front >= 0
          ? MathUtils.smoothstep(apart, 0.3, 1) *
            at.ride *
            MathUtils.lerp(dimmed.rest, dimmed.next, Math.max(0, 1 - Math.abs(i - at.front - 1)))
          : 0;
    const next = {
      live: i === at.playing,
      dim,
      // Lit one after another as the station powers on
      power: lit > ((i + 0.5) / held.length) * 0.95,
      site: i === at.live || up > 0.4 ? MathUtils.smoothstep(up, 0.05, 0.5) : 0,
      sharp: at.sharp,
      priority: Math.abs(i - Math.max(at.front, 0)),
    };
    changed ||=
      next.live !== drive.live ||
      next.power !== drive.power ||
      Math.abs(next.dim - drive.dim) > 0.001 ||
      Math.abs(next.site - drive.site) > 0.001 ||
      next.sharp !== drive.sharp;
    Object.assign(drive, next);
  });
  return changed;
}

/**
 * `/projects`: the fabrication yard, its hub on a lattice mast and round it
 * a helix of project screens, each held out by a robot arm. On the projects
 * page the camera rides the helix (`stationCamera` follows
 * worldStore.projectFocus down the spiral), so the helix holds still; the
 * arm brings the screen in front forward while the rest dim. An open project
 * page or modal (`focus`) does the same for that project, and its live site
 * (liveScreen) brings the screen right up to the camera. Elsewhere the helix
 * turns slowly.
 */
export function ProjectsStation({
  theme,
  projects,
  focus = -1,
}: {
  theme: WorldTheme;
  projects: WorldContent['projects'];
  focus?: number;
}) {
  // On-demand rendering (reduced motion) snaps instead of easing
  const snap = useThree((s) => s.frameloop === 'demand');
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const lite = useLite();
  const groupRef = useRef<Group>(null);
  const helixRef = useRef<Group>(null);
  const hubRef = useRef<Group>(null);

  const screens = useMemo(() => projects.slice(0, helix.screens), [projects]);
  const held = useMemo(() => createHeld(screens.length), [screens]);
  const collars = useMemo(() => collarHeights(screens.length), [screens]);
  const rig = useArmRig(screens.length, lite);

  // Drawn on demand, a live site opening or closing needs a frame of its own
  useEffect(() => onLiveScreen(() => invalidate()), [invalidate]);
  // The page keeps nothing on a screen that is gone
  useEffect(() => () => publishFrontScreen(-1, null, false), []);

  const settled = useRef(false);
  const opened = focus >= 0 && focus < screens.length ? focus : -1;

  useFrame(({ camera, clock, size }, delta) => {
    const group = groupRef.current;
    const spiral = helixRef.current;
    if (!spiral || !stationInRange(group, camera, 'projects')) return;
    const cam = camera as PerspectiveCamera;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const instant = snap || !settled.current;
    settled.current = true;

    // The project in front: an open one, else wherever the page has scrolled to
    const scrolled = worldStore.projectFocus;
    const front =
      opened >= 0
        ? opened
        : scrolled >= 0
          ? Math.min(settleFocus(scrolled), screens.length - 1)
          : -1;
    // At the top of the projects page the camera holds back on the whole
    // yard: the first screen only comes forward (and plays) on scroll
    const ride = front >= 0 ? 1 - (opened >= 0 ? 0 : projectIntro()) : 0;
    const nearest = Math.round(front);
    const arrived = front >= 0 && ride > 0.9 && Math.abs(front - nearest) < 0.06;
    // On the page (or a project's), sharp copies load ahead of the camera,
    // nearest the project in front first, so none is ever soft once it gets
    // there (flying in, they download and decode but wait to upload)
    const sharp =
      scrolled >= 0 || opened >= 0
        ? frontScreenWidth(size.width, size.height, gl.domElement.height)
        : 0;
    const live = liveScreen.index;
    const changed = driveScreens(held, {
      front,
      ride,
      playing: arrived ? nearest : -1,
      sharp,
      live,
    });
    // Drawn on demand, the screens read this a frame later: ask for that frame
    if (snap && changed) invalidate();

    // The camera rides the helix (stationCamera), so it holds still while a
    // project is in front; elsewhere it turns slowly with the page. Always
    // the short way round
    const angle = front >= 0 ? 0 : t * 0.035 + worldStore.scroll * 1.2;
    const turnTo = spiral.rotation.y + angleDelta(spiral.rotation.y, angle);
    if (instant) spiral.rotation.y = turnTo;
    else easing.damp(spiral.rotation, 'y', turnTo, 0.35, dt);
    spiral.updateWorldMatrix(true, false);

    camLocal.copy(cam.position);
    spiral.worldToLocal(camLocal);
    placeLive(cam, size.width, size.height, spiral);
    const distance = frontScreenDistance(size.width, size.height);
    held.forEach((screen, i) => {
      const near = front >= 0 ? Math.max(0, 1 - Math.abs(i - front)) * ride : 0;
      moveScreen(screen, near, i === live, distance, instant, dt);
    });
    solveArms(rig, held, collars);

    // Where the screen in front is, for what the page puts on it
    const shown = live >= 0 ? live : arrived ? nearest : -1;
    const screen = shown >= 0 ? held[shown] : null;
    if (screen?.group && !worldStore.flight.active) {
      const rect = displayRect(screen.group, cam, size.width, size.height);
      const steady =
        live >= 0
          ? screen.live === 1 && worldStore.velocity < 0.02
          : Math.abs(screen.speed) < 0.05 && screen.live === 0 && worldStore.velocity < 1.2;
      publishFrontScreen(shown, rect, steady);
    } else publishFrontScreen(-1, null, false);

    const hub = hubRef.current;
    if (hub) hub.rotation.y = 0.4 + t * 0.1 + worldStore.pointerX * 0.2;
  });

  return (
    <StationScope station="projects">
      <group ref={groupRef} position={stationPositions.projects}>
        <group ref={helixRef}>
          {screens.map((screen, i) => (
            <ProjectScreen
              key={screen.slug}
              ref={(group) => {
                held[i].group = group;
              }}
              project={screen}
              tone={i + 1}
              theme={theme}
              drive={held[i].drive}
              position={held[i].home}
              onOpen={(point) => {
                spawnPing(point);
                openProject(screen.slug);
              }}
            />
          ))}
          <RobotArms rig={rig} />
        </group>

        {/* The fabrication yard: its hub on a lattice mast, the helix of work held out round it */}
        <Mast position={[0, mast.bottom, 0]} length={mast.top - mast.bottom} />
        <NavLights lights={spineLights} size={0.04} />
        <group ref={hubRef}>
          <StationHull station="projects" height={2.7} theme={theme} />
        </group>
      </group>
    </StationScope>
  );
}
