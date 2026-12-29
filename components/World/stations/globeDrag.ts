import { MathUtils } from 'three';

import type { ThreeEvent } from '@react-three/fiber';

/* ------------------------------------------------------------------
   Turning the Earth by hand: a drag looks round the globe, momentum
   carries it on, and left alone it eases back to Britain.
   ------------------------------------------------------------------ */

/** Degrees the visitor has turned the view from rest, plus momentum */
export interface GlobeDrag {
  lng: number;
  lat: number;
  /** Degrees of longitude a second, carried on after a flick */
  velocity: number;
  dragging: boolean;
  /** When it was last let go (performance.now(), ms) */
  releasedAt: number;
  lastX: number;
  lastY: number;
  lastTime: number;
}

export const createGlobeDrag = (): GlobeDrag => ({
  lng: 0,
  lat: 0,
  velocity: 0,
  dragging: false,
  releasedAt: -Infinity,
  lastX: 0,
  lastY: 0,
  lastTime: 0,
});

/** Degrees a pixel of drag turns the globe */
const perPixel = 0.3;
/** The latitudes a drag can look straight down on: nearly to the poles */
const reach = 78;
/** Milliseconds a turned globe waits before it goes back to Britain */
const patience = 9000;

/** Momentum after a flick, then home again after a while (at once if `recall`) */
export function stepGlobeDrag(drag: GlobeDrag, dt: number, recall: boolean) {
  if (drag.dragging) return;
  drag.lng += drag.velocity * dt;
  drag.velocity *= Math.exp(-1.7 * dt);
  if (!recall && performance.now() - drag.releasedAt < patience) return;
  // The short way round
  drag.lng = MathUtils.euclideanModulo(drag.lng + 180, 360) - 180;
  const rate = recall ? 2.6 : 0.9;
  drag.lng = MathUtils.damp(drag.lng, 0, rate, dt);
  drag.lat = MathUtils.damp(drag.lat, 0, rate, dt);
}

/**
 * The globe sits behind the page, so the same press would also start a text
 * selection in the copy under the pointer. Nothing selects until release.
 */
function holdSelection() {
  const root = document.documentElement;
  const block = (event: Event) => event.preventDefault();
  window.getSelection()?.removeAllRanges();
  root.classList.add('world-dragging');
  document.addEventListener('selectstart', block);
  return () => {
    root.classList.remove('world-dragging');
    document.removeEventListener('selectstart', block);
  };
}

/** Pixels a touch's later moves wait for, and its first (see `gate`) */
const slop = 6;
const firstSlop = 2.5;

/**
 * A touch that starts on the globe and runs sideways turns it; one that runs
 * up or down still scrolls the page (the globe sits in the gap a thumb
 * scrolls from on phones). Whether a touch may scroll is settled as it
 * starts, before any handler could change touch-action, so while the globe
 * is in view listeners decide instead. The globe's pointerdown, which the
 * browser sends just before touchstart, marks the touch; a cancelable move
 * then claims it, cancelling the scroll on every move from then on, or lets
 * it go. Chrome holds moves back until the touch is past its own slop, then
 * sends one cancelable move, so the first move must decide; iOS sends every
 * move from the first pixel, so later ones wait for a clearer swipe. The
 * distances are in screen pixels, whatever the pinch zoom
 */
const gate = { pending: false, claimed: false, armed: false, id: -1, x: 0, y: 0, moves: 0 };

function noteTouch(event: TouchEvent) {
  if (!gate.pending) return;
  const touch = event.changedTouches[0];
  if (event.touches.length > 1 || !touch) {
    gate.pending = false;
    return;
  }
  Object.assign(gate, { id: touch.identifier, x: touch.clientX, y: touch.clientY, moves: 0 });
}

function claimTouch(event: TouchEvent) {
  if (gate.claimed) {
    // On every move: iOS scrolls anyway if only the first is cancelled
    if (event.cancelable) event.preventDefault();
    return;
  }
  // Once the page is scrolling its moves can't be cancelled (and pointercancel ends the drag)
  if (!gate.pending || !event.cancelable) return;
  const touch = [...event.touches].find((item) => item.identifier === gate.id);
  if (event.touches.length > 1 || !touch) {
    gate.pending = false;
    return;
  }
  const across = Math.abs(touch.clientX - gate.x);
  const down = Math.abs(touch.clientY - gate.y);
  const travel = Math.hypot(across, down) * (window.visualViewport?.scale ?? 1);
  if (travel < (gate.moves++ === 0 ? firstSlop : slop)) return;
  gate.pending = false;
  if (across > down * 1.5) {
    gate.claimed = true;
    event.preventDefault();
  }
}

/** Listens for touches to claim only while the globe is in view: a listener that may cancel a scroll slows it */
export function armTouch(on: boolean) {
  if (gate.armed === on) return;
  gate.armed = on;
  if (on) {
    document.addEventListener('touchstart', noteTouch, { passive: true });
    document.addEventListener('touchmove', claimTouch, { passive: false });
  } else {
    document.removeEventListener('touchstart', noteTouch);
    document.removeEventListener('touchmove', claimTouch);
  }
}

/**
 * Starts a drag on the globe; window listeners follow the pointer until
 * release. A touch turns nothing until it is claimed: it may yet scroll the
 * page, which ends the drag with a pointercancel. `repaint` draws a frame
 * where the world only draws on demand (reduced motion)
 */
export function startGlobeDrag(
  drag: GlobeDrag,
  e: ThreeEvent<PointerEvent>,
  restingLat: number,
  repaint: () => void
) {
  e.stopPropagation();
  e.nativeEvent.preventDefault();
  const pointer = e.pointerId;
  const touch = e.pointerType === 'touch';
  if (touch) Object.assign(gate, { pending: true, claimed: false });
  const release = holdSelection();
  drag.dragging = true;
  drag.velocity = 0;
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
  drag.lastTime = performance.now();
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointer || (touch && !gate.claimed)) return;
    const now = performance.now();
    const step = -(event.clientX - drag.lastX) * perPixel;
    drag.lng += step;
    drag.lat = MathUtils.clamp(
      drag.lat + (event.clientY - drag.lastY) * perPixel,
      -reach - restingLat,
      reach - restingLat
    );
    drag.velocity = MathUtils.clamp(
      step / Math.max((now - drag.lastTime) / 1000, 1 / 120),
      -260,
      260
    );
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastTime = now;
    repaint();
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    // Held still before letting go: no flick
    if (performance.now() - drag.lastTime > 120) drag.velocity = 0;
    drag.dragging = false;
    drag.releasedAt = performance.now();
    gate.pending = gate.claimed = false;
    release();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    repaint();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
