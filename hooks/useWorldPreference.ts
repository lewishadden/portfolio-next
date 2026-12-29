'use client';

import { useSyncExternalStore } from 'react';

/** localStorage key; ThemeScript reads it before hydration to avoid a flash */
export const worldStorageKey = 'world';

const listeners = new Set<() => void>();
/** In-memory copy of the choice, so it applies even when storage is blocked */
let override: boolean | undefined;

function subscribe(callback: () => void) {
  listeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== worldStorageKey) return;
    override = undefined; // another tab changed it — storage is the truth again
    callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

function readEnabled() {
  if (override !== undefined) return override;
  try {
    return localStorage.getItem(worldStorageKey) !== 'off';
  } catch {
    return true;
  }
}

function setWorldEnabled(next: boolean) {
  override = next;
  try {
    if (next) localStorage.removeItem(worldStorageKey);
    else localStorage.setItem(worldStorageKey, 'off');
  } catch {
    // Storage blocked — the choice still applies until reload
  }
  listeners.forEach((listener) => listener());
}

/**
 * Switches the world off for this visit without recording it as the
 * visitor's choice: it broke down (its code didn't download, the browser
 * keeps dropping its WebGL context), and the header's toggle, still
 * working, gives it another go
 */
export function suspendWorld() {
  override = false;
  listeners.forEach((listener) => listener());
}

let support: boolean | undefined;
const supportListeners = new Set<() => void>();

const saveData = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

function subscribeSupport(callback: () => void) {
  supportListeners.add(callback);
  return () => {
    supportListeners.delete(callback);
  };
}

/**
 * WebGL API present and Save-Data off. Deliberately cheap: creating a context
 * just to check costs tens of milliseconds (more to release it), so the real
 * test is the world's own canvas — if that fails, `reportWebGLUnavailable`
 * flips this to false.
 */
function readSupported() {
  if (support !== undefined) return support;
  try {
    return typeof WebGLRenderingContext !== 'undefined' && !saveData();
  } catch {
    return false;
  }
}

/** Called when creating the world's WebGL context fails */
export function reportWebGLUnavailable() {
  support = false;
  supportListeners.forEach((listener) => listener());
}

/** How many times the world has been started afresh (World mounts a new canvas for each) */
let starts = 0;
const readStarts = () => starts;

/** Another go at starting the world, whatever stopped it (or has it stuck) */
export function restartWorld() {
  starts += 1;
  support = undefined;
  setWorldEnabled(true);
  supportListeners.forEach((listener) => listener());
}

export function useWorldStarts() {
  return useSyncExternalStore(subscribe, readStarts, () => 0);
}

/**
 * Whether the 3D world may run: the device can (`supported`) and the visitor
 * has not switched it off (`enabled`, persisted). SSR-safe — the server
 * renders as "enabled but unsupported", i.e. the static fallback.
 */
export function useWorldPreference() {
  const enabled = useSyncExternalStore(subscribe, readEnabled, () => true);
  const supported = useSyncExternalStore(subscribeSupport, readSupported, () => false);

  return { enabled, supported, setEnabled: setWorldEnabled };
}
