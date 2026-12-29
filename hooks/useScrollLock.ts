'use client';

import { useEffect } from 'react';
import { useLenis } from 'lenis/react';

import type Lenis from 'lenis';

/* Page scroll lock shared by every open dialog (one may still be exiting, or be under another) */
let scrollLocks = 0;
let lockedY = 0;

// overflow: hidden stops the visitor scrolling, but not programmatic scrolls
// (find-in-page, assistive tech, scrollIntoView): put the page straight back
const holdScroll = () => {
  if (window.scrollY !== lockedY) window.scrollTo({ top: lockedY, behavior: 'instant' });
};

function lockScroll(lenis: Lenis | undefined) {
  scrollLocks += 1;
  if (scrollLocks > 1) return;
  lockedY = window.scrollY;
  const root = document.documentElement;
  root.style.overflow = 'hidden';
  root.style.scrollbarGutter = 'stable';
  lenis?.stop();
  window.addEventListener('scroll', holdScroll);
}

function unlockScroll(lenis: Lenis | undefined) {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks > 0) return;
  window.removeEventListener('scroll', holdScroll);
  const root = document.documentElement;
  root.style.overflow = '';
  root.style.scrollbarGutter = '';
  lenis?.start();
}

/** Freezes the page (native and Lenis smooth scroll) behind a dialog for as long as it is mounted */
export function useScrollLock() {
  const lenis = useLenis();
  useEffect(() => {
    lockScroll(lenis);
    return () => unlockScroll(lenis);
  }, [lenis]);
}
