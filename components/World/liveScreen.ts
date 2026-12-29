/**
 * The project screen in front, shared between the page and the world: where
 * it is on the page (so the page can put controls on it), and whether its
 * live site is in use, which brings it up close and square to the camera
 * with the real site laid over it (components/LiveSite). No three.js here.
 */

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrontScreen {
  /** The project on it, -1 while none is in front */
  index: number;
  /** Its display on the page, in CSS pixels; square to the page only while its site is in use */
  rect: ScreenRect;
  /** It has stopped moving */
  settled: boolean;
}

export const liveScreen = {
  /** The project whose live site is in use, -1 for none. The world brings its screen up close */
  index: -1,
  /** The screen in front, as the world last drew it */
  front: { index: -1, rect: { x: 0, y: 0, width: 0, height: 0 }, settled: false } as FrontScreen,
};

const listeners = new Set<(front: FrontScreen) => void>();

export function onFrontScreen(listener: (front: FrontScreen) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const useListeners = new Set<() => void>();

/** Subscribe to a live site being opened or closed */
export function onLiveScreen(listener: () => void) {
  useListeners.add(listener);
  return () => {
    useListeners.delete(listener);
  };
}

/** Brings a project's screen up close for its live site; -1 sends it back */
export function setLiveScreen(index: number) {
  if (liveScreen.index === index) return;
  liveScreen.index = index;
  useListeners.forEach((listener) => listener());
}

/** Called by the world each frame; listeners only hear about real changes */
export function publishFrontScreen(index: number, rect: ScreenRect | null, settled: boolean) {
  const { front } = liveScreen;
  const moved =
    !!rect &&
    (Math.abs(rect.x - front.rect.x) > 0.25 ||
      Math.abs(rect.y - front.rect.y) > 0.25 ||
      Math.abs(rect.width - front.rect.width) > 0.25 ||
      Math.abs(rect.height - front.rect.height) > 0.25);
  if (index === front.index && settled === front.settled && !moved) return;
  front.index = index;
  front.settled = settled;
  if (rect) Object.assign(front.rect, rect);
  listeners.forEach((listener) => listener(front));
}

/** A screen's proportions (screenSize in ProjectScreen) */
export const displayAspect = 1.6;
/** Height of the bar over a live site, and its distance from the display (the housing's edge is in between) */
export const liveBar = { height: 44, gap: 28 };

/**
 * Where a live site's display goes in a window this size: as large as it
 * can be with the bar over it and the world still in view all round
 */
export function liveSiteRect(width: number, height: number): ScreenRect {
  const bar = liveBar.height + liveBar.gap;
  const w = Math.round(Math.min(width * 0.82, (height * 0.89 - bar) * displayAspect));
  const h = Math.round(w / displayAspect);
  return {
    x: Math.round((width - w) / 2),
    y: Math.round((height - h - bar) / 2 + bar),
    width: w,
    height: h,
  };
}
