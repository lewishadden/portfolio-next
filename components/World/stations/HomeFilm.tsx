'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, MathUtils, Vector3 } from 'three';

import { projectPath } from 'utils/projectPaths';

import { NavLights } from '../parts';
import { ProjectScreen, createScreenDrive, screenSize } from '../ProjectScreen';
import { baseFov, filmScale, filmScreens, isWideViewport } from '../stations';
import { navigateTo, worldStore } from '../worldStore';

import type { NavLight } from '../parts';
import type { ScreenProject } from '../screenShots';
import type { WorldTheme } from '../utils';

/* ------------------------------------------------------------------
   The home page's film: three cinema-sized screens standing off in the
   dark round the gateway hub. As the page scrolls to an act the camera
   flies to its screen (the poses are in stations.ts, beside the other
   sections'), and the page's own scroll then scrolls the site on it.
   Nothing here runs on narrow layouts, where the page shows the
   screenshots itself.
   ------------------------------------------------------------------ */

const { width, height } = screenSize;
/** Marker lamps on the housing's corners: how you'd find it in the dark */
const lamps: NavLight[] = [
  { position: [-width / 2 - 0.05, height / 2 + 0.05, 0], kind: 'red' },
  { position: [width / 2 + 0.05, height / 2 + 0.05, 0], kind: 'green', phase: 0.5 },
];

const centre = new Vector3();

function Screen({
  act,
  project,
  theme,
}: {
  act: number;
  project: ScreenProject;
  theme: WorldTheme;
}) {
  const groupRef = useRef<Group>(null);
  const place = filmScreens[act];
  const drive = useMemo(() => createScreenDrive({ priority: act, power: false }), [act]);
  // A page taller than the screen follows the visitor's scroll; one that fits plays its own shots
  const tall = project.images[0]?.tall === true;

  useFrame(({ camera, size, viewport }) => {
    const group = groupRef.current;
    if (!group) return;
    const wide = isWideViewport(size.width, size.height);
    // How near the page is to this act: 0 in it, 1 a whole act away
    const away = Math.abs(worldStore.sectionFocus - act - 0.45);
    const near = wide && worldStore.film.length > 0 && away < 1.35;
    group.visible = near;
    if (!near) return;
    playAct(drive, {
      live: away < 0.45,
      scrub: tall ? MathUtils.clamp(worldStore.film[act] ?? 0, 0, 1) : -1,
      // Its width on the canvas, for a copy of the shot that is sharp at that size
      pixels:
        (width * filmScale * size.height * viewport.dpr) /
        (2 *
          Math.tan((baseFov * Math.PI) / 360) *
          Math.max(camera.position.distanceTo(group.getWorldPosition(centre)), 4)),
      near: away < 0.9,
    });
  });

  return (
    <group
      ref={groupRef}
      position={place.at}
      rotation={[0, place.yaw, 0]}
      scale={filmScale}
      visible={false}
    >
      <ProjectScreen
        project={project}
        tone={act % 2}
        theme={theme}
        drive={drive}
        hint="Click to read about it"
        onOpen={() => navigateTo(projectPath(project.slug))}
      />
      <NavLights lights={lamps} />
    </group>
  );
}

function playAct(
  drive: ReturnType<typeof createScreenDrive>,
  act: { live: boolean; scrub: number; pixels: number; near: boolean }
) {
  drive.power = act.near;
  drive.live = act.live;
  drive.scrub = act.scrub;
  drive.sharp = act.near ? Math.round(act.pixels) : 0;
}

/** `film` lists the acts by project slug */
export function HomeFilm({
  film,
  projects,
  theme,
}: {
  film: string[];
  projects: ScreenProject[];
  theme: WorldTheme;
}) {
  const acts = film
    .slice(0, filmScreens.length)
    .map((slug) => projects.find((project) => project.slug === slug));
  return (
    <>
      {acts.map(
        (project, act) =>
          project && <Screen key={project.slug} act={act} project={project} theme={theme} />
      )}
    </>
  );
}
