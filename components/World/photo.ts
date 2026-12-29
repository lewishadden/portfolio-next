import { useSyncExternalStore } from 'react';

import { stationNames, stationPositions } from './routes';
import { worldStore } from './worldStore';

import type { StationKey } from './routes';

/* ------------------------------------------------------------------
   Photo mode in free roam: frame a shot, take it home as a postcard, and
   share a link that opens the world at exactly that view. No three.js
   here: PhotoProbe does the part inside the canvas.
   ------------------------------------------------------------------ */

/** Colour looks as 4x5 matrices, so the live preview (an SVG filter) and the saved picture match */
export const looks = {
  natural: { label: 'Natural', matrix: null },
  film: {
    label: 'Film',
    matrix: [
      1.06, 0.06, 0.02, 0, 0.018, 0.02, 1.0, 0.03, 0, 0.012, 0.0, 0.06, 0.86, 0, 0.022, 0, 0, 0, 1,
      0,
    ],
  },
  mono: {
    label: 'Mono',
    matrix: [
      0.34, 0.68, 0.1, 0, -0.03, 0.34, 0.68, 0.1, 0, -0.03, 0.34, 0.68, 0.1, 0, -0.03, 0, 0, 0, 1,
      0,
    ],
  },
} as const;
export type Look = keyof typeof looks;

export interface PhotoState {
  open: boolean;
  /** Field of view in degrees (a longer lens is smaller) and tilt in radians */
  fov: number;
  roll: number;
  look: Look;
}

const rested: PhotoState = { open: false, fov: 42, roll: 0, look: 'natural' };
let state = rested;
const listeners = new Set<() => void>();

export const photo = {
  get: () => state,
  set(next: Partial<PhotoState>) {
    state = { ...state, ...next };
    document.documentElement.toggleAttribute('data-world-photo', state.open);
    listeners.forEach((listener) => listener());
  },
  close: () => photo.set(rested),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
const atRest = () => rested;
export const usePhoto = () => useSyncExternalStore(photo.subscribe, photo.get, atRest);

/* ---------------------------------- Taking one ---------------------------------- */

let waiting: ((picture: Blob | null) => void) | null = null;

/** The next frame, straight off the canvas (PhotoProbe hands it over the moment it is drawn) */
export function takePicture() {
  waiting?.(null);
  return new Promise<Blob | null>((resolve) => {
    waiting = resolve;
  });
}

export const pictureWanted = () => waiting !== null;
export function deliverPicture(picture: Blob | null) {
  waiting?.(picture);
  waiting = null;
}

/* ---------------------------------- Views as links ---------------------------------- */

export interface View {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  fov: number;
}

/** Each number's scale in the link, and how far it may go: a link can't put anyone outside the world */
const fields = [
  ['x', 40, 520],
  ['y', 40, 520],
  ['z', 40, 640],
  ['yaw', 5000, Math.PI],
  ['pitch', 5000, 1.35],
  ['roll', 5000, 0.8],
  ['fov', 100, 75],
] as const;
const version = 1;

/** A view as about twenty characters for the address bar */
export function encodeView(view: View) {
  const bytes = new DataView(new ArrayBuffer(1 + fields.length * 2));
  bytes.setUint8(0, version);
  fields.forEach(([key, scale, limit], i) => {
    const value = Math.max(-limit, Math.min(limit, view[key]));
    bytes.setInt16(1 + i * 2, Math.round(value * scale));
  });
  return btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Reads one back; null for anything that isn't exactly one */
export function decodeView(token: string): View | null {
  if (!/^[\w-]{10,40}$/.test(token)) return null;
  try {
    const raw = atob(token.replaceAll('-', '+').replaceAll('_', '/'));
    if (raw.length !== 1 + fields.length * 2 || raw.charCodeAt(0) !== version) return null;
    const bytes = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer);
    const view = Object.fromEntries(
      fields.map(([key, scale, limit], i) => {
        const value = bytes.getInt16(1 + i * 2) / scale;
        return [key, Math.max(-limit, Math.min(limit, value))];
      })
    ) as unknown as View;
    view.fov = Math.max(12, view.fov);
    return view;
  } catch {
    return null;
  }
}

/** The view a link asked for, until free roam has gone there */
let arrival: View | null = null;
export const viewParam = 'view';
export function expectArrival(view: View | null) {
  arrival = view;
}
export function takeArrival() {
  const view = arrival;
  arrival = null;
  return view;
}

/** What the camera sees now, as a link to open it again */
export function linkToHere(view: View) {
  const url = new URL('/', window.location.origin);
  url.searchParams.set(viewParam, encodeView(view));
  return url.href;
}

/** The nearest station's craft, for the caption */
export function nearestCraft() {
  const { x, y, z } = worldStore.camera;
  let name = '';
  let best = Infinity;
  for (const key of Object.keys(stationPositions) as StationKey[]) {
    const [sx, sy, sz] = stationPositions[key];
    const distance = Math.hypot(sx - x, sy - y, sz - z);
    if (distance < best) {
      best = distance;
      name = stationNames[key].craft;
    }
  }
  return name;
}

/* ---------------------------------- The postcard ---------------------------------- */

const clampByte = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

function develop(ctx: CanvasRenderingContext2D, width: number, height: number, look: Look) {
  const { matrix } = looks[look];
  if (!matrix) return;
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    for (let c = 0; c < 3; c++) {
      const m = c * 5;
      data[i + c] = clampByte(
        matrix[m] * r + matrix[m + 1] * g + matrix[m + 2] * b + matrix[m + 4] * 255
      );
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Sets the picture on a white card with where and when it was taken */
export async function makePostcard(picture: Blob, look: Look, place: string) {
  const bitmap = await createImageBitmap(picture);
  const { width, height } = bitmap;
  const shot = document.createElement('canvas');
  shot.width = width;
  shot.height = height;
  const shotCtx = shot.getContext('2d', { willReadFrequently: look !== 'natural' });
  if (!shotCtx) return picture;
  shotCtx.drawImage(bitmap, 0, 0);
  bitmap.close();
  develop(shotCtx, width, height, look);

  const border = Math.round(Math.min(width, height) * 0.035);
  const strip = Math.round(border * 2.4);
  const card = document.createElement('canvas');
  card.width = width + border * 2;
  card.height = height + border + strip;
  const ctx = card.getContext('2d');
  if (!ctx) return picture;
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, card.width, card.height);
  ctx.drawImage(shot, border, border);
  const styles = getComputedStyle(document.documentElement);
  const face = (name: string) => styles.getPropertyValue(name).trim() || 'system-ui, sans-serif';
  const baseline = height + border + strip * 0.56;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14161d';
  ctx.font = `700 ${Math.round(border * 0.78)}px ${face('--font-display')}`;
  ctx.fillText(place, border, baseline);
  const taken = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date());
  ctx.fillStyle = '#5b5f6b';
  ctx.font = `400 ${Math.round(border * 0.6)}px ${face('--font-sans')}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${taken}  ·  ${window.location.host}`, card.width - border, baseline);
  return new Promise<Blob>((resolve) => {
    card.toBlob((blob) => resolve(blob ?? picture), 'image/jpeg', 0.93);
  });
}
