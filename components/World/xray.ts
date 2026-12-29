import { useSyncExternalStore } from 'react';

import { worldStore } from './worldStore';

import type { StationKey } from './routes';

/* ------------------------------------------------------------------
   X-ray: one sweep turns the photoreal scene into the engineering
   drawing it was built from (XrayEffect in optics.ts), with notes pinned
   to the parts saying what each one really is. No three.js here: the page's
   buttons, the palette and the overlay read it.
   ------------------------------------------------------------------ */

let on = false;
const listeners = new Set<() => void>();

export const xray = {
  get: () => on,
  set(next: boolean) {
    if (on === next) return;
    on = next;
    const root = document.documentElement;
    if (on) root.dataset.worldXray = 'on';
    else delete root.dataset.worldXray;
    listeners.forEach((listener) => listener());
  },
  toggle: () => xray.set(!on),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

const off = () => false;
export const useXray = () => useSyncExternalStore(xray.subscribe, xray.get, off);

/** Something in a station worth explaining: where it is (station-local), and what it is made of */
export interface XrayNote {
  at: [number, number, number];
  title: string;
  text: string;
  /** Which way the label sits from its point */
  side: 'left' | 'right';
}

export const xrayNotes: Partial<Record<StationKey, XrayNote[]>> = {
  home: [
    {
      at: [0.1, 1.45, 0.6],
      title: 'Astronaut',
      text: '110,000 triangles on 28 bones. Every pose is written in code and solved when it loads.',
      side: 'left',
    },
    {
      at: [2.9, -1.4, -1.9],
      title: 'Gate',
      text: 'The view through it is another page’s sky, bent in the shader. No second scene.',
      side: 'right',
    },
    {
      at: [4.4, 4.6, -15],
      title: 'Hull',
      text: 'Shadow in the seams is baked into the vertices, one ray at a time. Windows light by threshold.',
      side: 'right',
    },
  ],
  about: [
    {
      at: [0.1, 1.5, 0.4],
      title: 'Tether',
      text: 'Seventy-three rings of six points, redrawn every frame so it never looks stiff.',
      side: 'right',
    },
    {
      at: [-3.4, 4.4, -14],
      title: 'Habitat',
      text: 'Scuffs vary how shiny the paint is, so the sun breaks up as it slides over.',
      side: 'left',
    },
  ],
  experience: [
    {
      at: [0, 1.2, 0],
      title: 'The climb',
      text: 'The page’s scroll is the camera’s height. One module for each employer.',
      side: 'right',
    },
  ],
  projects: [
    {
      at: [0, 1.6, 0],
      title: 'Screens',
      text: 'Shots are decoded in a worker and sent to the GPU one a frame, so the ride never stutters.',
      side: 'left',
    },
  ],
  skills: [
    {
      at: [0, 0.4, 2],
      title: 'Gas giant',
      text: 'Bands, rings and both sets of shadows are worked out per pixel in one shader.',
      side: 'left',
    },
  ],
  contact: [
    {
      at: [0, 1.6, 0.8],
      title: 'Earth',
      text: 'The line between day and night is where it really is right now.',
      side: 'left',
    },
  ],
};

/** Where each note's point is on screen: written every frame by XrayProbe, read by the overlay */
export const notePoints: { x: number; y: number; shown: boolean }[] = [];

/** The scene's cost, in words for the overlay's title block */
export function sceneCost() {
  const { calls, triangles, textures } = worldStore.stats;
  return { calls, triangles, textures };
}
