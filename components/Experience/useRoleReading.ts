import { useEffect } from 'react';

import { climbing } from 'components/World/climb';
import { roleStops } from 'components/World/tower';
import { worldStore } from 'components/World/worldStore';

import type { RefObject } from 'react';

/** Line down the viewport (share of its height) where a role is being read */
const readingLine = 0.52;

const centreOf = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
};

/**
 * Tells the 3D tower what is being read: which role is at the reading line,
 * as a fractional index (worldStore.roleFocus, the camera rides to its
 * module and it lights), and how much the promotion ladder has the view
 * (worldStore.roleLadder, the camera backs off to all of its levels). Above
 * the first role the index eases in from -0.6, the shot down the whole
 * tower; past the last it runs on by 0.4, to its foot
 */
export function useRoleReading(rootRef: RefObject<HTMLElement | null>, companies: string[]) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const roles = [...root.querySelectorAll('[data-role]')];
    const ladder = root.querySelector('[data-ladder]');
    if (!roles.length) return;
    const stops = roleStops(companies);
    let frame = 0;
    const update = () => {
      frame = 0;
      // The replayed climb has the camera
      if (climbing()) return;
      // Every time: a tour of the world clears it as it leaves
      worldStore.roleStops = stops;
      const line = window.innerHeight * readingLine;
      const reach = window.innerHeight * 0.8;
      const centres = roles.map(centreOf);
      const last = centres.length - 1;
      let focus: number;
      if (line <= centres[0]) {
        focus = -0.6 + 0.6 * Math.max(0, 1 - (centres[0] - line) / reach);
      } else if (line >= centres[last]) {
        focus = last + 0.4 * Math.min(1, (line - centres[last]) / reach);
      } else {
        const i = centres.findIndex((centre, n) => line >= centre && line < centres[n + 1]);
        focus = i + (line - centres[i]) / (centres[i + 1] - centres[i]);
      }
      worldStore.roleFocus = focus;
      if (ladder) {
        const { height } = ladder.getBoundingClientRect();
        const away = Math.max(0, Math.abs(centreOf(ladder) - line) - height * 0.2);
        worldStore.roleLadder = Math.max(0, 1 - away / (window.innerHeight * 0.46));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      worldStore.roleFocus = -1;
      worldStore.roleLadder = 0;
      worldStore.roleStops = [];
    };
  }, [rootRef, companies]);
}
