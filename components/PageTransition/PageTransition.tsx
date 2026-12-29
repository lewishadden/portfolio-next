'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { m, useAnimationControls } from 'framer-motion';
import { useLenis } from 'lenis/react';
import { usePathname } from 'next/navigation';

import { barePath } from '@/components/SiteOnly/barePath';
import { readPageScroll } from '@/components/World/pageInputs';
import { stationForPath } from '@/components/World/routes';
import { onFlight, worldStore } from '@/components/World/worldStore';
import { useServed } from '@/hooks/useHydrated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useRouteKey } from '@/hooks/useRouteKey';
import { releaseSnapshot, watchNavigation, worldIsLive } from './pageSnapshot';
import { arrive, remember, scrollPageTo, watchScroll } from './scrollMemory';

import type { StationKey } from '@/components/World/routes';

import './PageTransition.scss';

/** Longest the copy waits for the camera before showing anyway */
const maxHold = 6500;

type Controls = ReturnType<typeof useAnimationControls>;

/** One route's page. The one that came in the server's HTML is already being read, so it just stays */
function PageEntrance({
  controls,
  still,
  children,
}: {
  controls: Controls;
  still: boolean;
  children: React.ReactNode;
}) {
  const served = useServed();
  const ref = useRef<HTMLDivElement>(null);
  return (
    <m.div
      ref={ref}
      // The title opens as it arrives, as a film's does (page.scss)
      onAnimationStart={() => {
        if (!served) ref.current?.setAttribute('data-arriving', '');
      }}
      initial={served ? false : 'hidden'}
      animate={controls}
      variants={{
        hidden: { opacity: 0, y: still ? 0 : 20 },
        visible: {
          opacity: 1,
          y: 0,
          transitionEnd: { transform: 'none' },
          transition: { duration: 0.9, delay: 0.1, ease: [0.16, 1, 0.3, 1] },
        },
      }}
      style={{ overflow: 'clip' }}
    >
      {children}
    </m.div>
  );
}

/**
 * Route changes: the new page rises in. With the 3D world on, the copy waits
 * for the camera: it arrives as the flight makes its final approach, rather
 * than appearing over empty space, and the page you left goes with the camera
 * (a still copy rushing past or swinging away, see pageSnapshot). The first
 * page of a visit has no entrance: it is there from the first frame. A link
 * opens its page at the top; Back and Forward return to where the page was
 * left (see scrollMemory). The page also wears its station's colours from here
 * (html[data-station]).
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  // Keyed by route, not URL: the project modal's shallow URL change must not remount the grid
  const routeKey = useRouteKey();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const lenis = useLenis();
  const controls = useAnimationControls();
  const station = useRef<StationKey | null>(null);
  const route = useRef<string | null>(null);
  const flight = useRef(false);
  const entry = useRef({ routeKey: '', pathname: '' });
  const lenisRef = useRef(lenis);

  // Link clicks and Back / Forward snapshot the page they leave
  useEffect(() => watchNavigation(), []);

  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);
  useEffect(() => watchScroll(() => lenisRef.current), []);

  // Before paint, and before the camera hears of the move: it flies to where
  // the new page is scrolled (worldStore), so that has to be settled by then
  useLayoutEffect(() => {
    const last = entry.current;
    if (last.routeKey === routeKey && last.pathname === pathname) return;
    entry.current = { routeKey, pathname };
    const left = arrive();
    if (last.routeKey === routeKey) {
      // Only the address changed (the project modal's): the page stays where it is
      remember();
      return;
    }
    if (last.routeKey) scrollPageTo(left ?? 0, lenis);
    // A reload: the browser has scrolled it back, a few pixels out (it goes by
    // the content, still offset for its entrance), unless it couldn't. Further
    // off than that, the visitor has already moved on
    else if (left !== null && (window.scrollY < 2 || Math.abs(window.scrollY - left) < 64)) {
      scrollPageTo(left, lenis);
    }
    readPageScroll();
  }, [routeKey, pathname, lenis]);

  // Before paint, so the page you left never blinks out: is the camera
  // flying? If it is, that page's snapshot takes its place and leaves with it
  useLayoutEffect(() => {
    const previous = station.current;
    const next = stationForPath(pathname);
    station.current = next;
    flight.current = previous !== null && previous !== next && !reduceMotion && worldIsLive();
    worldStore.copyHeld = flight.current;
    releaseSnapshot(next, flight.current);
    const root = document.documentElement;
    root.dataset.station = next;
    if (route.current !== null && route.current !== routeKey) {
      // ThemeScript's failsafe showed the page that loaded before the app did; the next runs as usual
      delete root.dataset.failsafe;
    }
    route.current = routeKey;
  }, [routeKey, pathname, reduceMotion]);

  useEffect(() => {
    const next = station.current;
    if (!flight.current) {
      controls.start('visible');
      return;
    }
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      worldStore.copyHeld = false;
      controls.start('visible');
    };
    const stop = onFlight((event, to) => {
      if (to === next && event !== 'start') show();
    });
    const timer = window.setTimeout(show, maxHold);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [routeKey, pathname, reduceMotion, controls]);

  // The flight stick fills the screen by itself, which it can't inside anything that moves
  if (pathname === barePath) return children;

  return (
    <PageEntrance key={routeKey} controls={controls} still={reduceMotion}>
      {children}
    </PageEntrance>
  );
}
