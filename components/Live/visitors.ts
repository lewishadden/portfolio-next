import { useSyncExternalStore } from 'react';

/* ------------------------------------------------------------------
   Whether this visitor is seen by, and sees, others in free roam. On
   unless they say otherwise, or their browser does: Global Privacy
   Control starts it off. The HUD says which, and has the switch.
   ------------------------------------------------------------------ */

const storageKey = 'visitors';

const listeners = new Set<() => void>();
/** The choice in memory, so it holds even where storage is blocked */
let choice: boolean | undefined;

/** The browser asks sites not to share what it does */
export const privacySignal = () =>
  (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

function read() {
  if (choice !== undefined) return choice;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return saved === 'on';
  } catch {
    // Storage blocked: the default stands
  }
  return !privacySignal();
}

export function setVisitors(on: boolean) {
  choice = on;
  try {
    localStorage.setItem(storageKey, on ? 'on' : 'off');
  } catch {
    // Storage blocked: the choice still holds until the page reloads
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useVisitors = () => useSyncExternalStore(subscribe, read, () => false);
