'use client';

import { Component, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';

import { snapshotPage } from '@/components/PageTransition/pageSnapshot';
import { useTheme } from '@/contexts/ThemeContext';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useRouteKey } from '@/hooks/useRouteKey';
import { useWorldFocus } from '@/hooks/useWorldFocus';
import {
  reportWebGLUnavailable,
  suspendWorld,
  useWorldPreference,
  useWorldStarts,
} from '@/hooks/useWorldPreference';
import { projectSlugFromPath } from '@/utils/projectPaths';

import { readyBoot, reportBoot, useBooted, whenBooted } from './boot';
import { rememberLoaded } from './bootMemory';
import { ExploreHud } from './ExploreHud';
import { LaunchNotice } from './LaunchNotice';
import { NavRadar } from './NavRadar';
import {
  readPageScroll,
  usePageReading,
  useRoutePreview,
  useSkillHover,
  useTilt,
} from './pageInputs';
import { RoleTour } from './RoleTour';
import { TourOverlay } from './TourOverlay';
import { WorldTooltip } from './WorldTooltip';
import { XrayOverlay } from './XrayOverlay';
import { decodeView, expectArrival, viewParam } from './photo';
import { liteQuery, prefetchStationModel, stationForPath } from './routes';
import { launchWorldMode, useWorldMode, worldMode } from './worldMode';
import { dropFlight, setDocking, worldNavigateEvent, worldStore } from './worldStore';

import type { ReactNode } from 'react';
import type { WorldContent } from './types';

import './World.scss';

/** How long the docking sequence plays before the page opens (ms; World.scss's clamps match) */
const dockTime = 1700;

/**
 * A lost WebGL context usually comes back within a second or two; past this
 * a new canvas is tried without it (ms). If it is lost more than
 * `maxLosses` times in `lossMemory`, the world stays off
 */
const restoreWait = 4000;
const maxLosses = 2;
const lossMemory = 10 * 60 * 1000;

// three.js + R3F live in their own chunk, fetched after the page is interactive
const loadCanvas = () => dynamic(() => import('./WorldCanvas'), { ssr: false });
let WorldCanvas = loadCanvas();

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * The canvas is the WebGL support test: if creating its context fails, the
 * world is unavailable and the 2D renders show. Anything else that stops it
 * (its chunk not downloading, mostly) may well work another time: it
 * switches off for now, and the toggle or the launch notice tries again.
 */
class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (process.env.NODE_ENV !== 'production') console.warn('[World] failed to start', error);
    if (error instanceof Error && error.message.includes('WebGL')) {
      reportWebGLUnavailable();
    } else {
      // React keeps a failed download's result: the next go needs a component of its own
      WorldCanvas = loadCanvas();
      suspendWorld();
    }
    // Nothing more to wait for: the page has its 2D renders
    readyBoot();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Hovering or focusing an internal link starts downloading that station's model */
function useModelPrefetch(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onIntent = (e: Event) => {
      const link = e.target instanceof Element ? e.target.closest('a[href^="/"]') : null;
      if (link instanceof HTMLAnchorElement) prefetchStationModel(new URL(link.href).pathname);
    };
    document.addEventListener('pointerover', onIntent, { passive: true });
    document.addEventListener('focusin', onIntent);
    return () => {
      document.removeEventListener('pointerover', onIntent);
      document.removeEventListener('focusin', onIntent);
    };
  }, [active]);
}

/** Feeds scroll + pointer into the world store without touching React state */
function useWorldInputs() {
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      worldStore.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      worldStore.pointerY = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    readPageScroll();
    window.addEventListener('scroll', readPageScroll, { passive: true });
    window.addEventListener('resize', readPageScroll);
    window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      window.removeEventListener('scroll', readPageScroll);
      window.removeEventListener('resize', readPageScroll);
      window.removeEventListener('pointermove', onPointer);
    };
  }, []);
}

/**
 * The persistent 3D world behind every page. Lives in the root layout so the
 * canvas survives navigation — route changes fly the camera between stations.
 */
export function World({ content }: { content: WorldContent }) {
  const pathname = usePathname();
  const routeKey = useRouteKey();
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const lite = useMediaQuery(liteQuery);
  const { enabled, supported } = useWorldPreference();

  // A shared photo's link: free roam, at the view it was taken from. Not for
  // a visitor who has switched the world off: they get the page
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const view = decodeView(params.get(viewParam) ?? '');
    if (!view) return;
    return whenBooted(() => {
      window.history.replaceState(window.history.state, '', window.location.pathname);
      let off = false;
      try {
        off = localStorage.getItem('world') === 'off';
      } catch {
        // Storage blocked: the world is on
      }
      if (off) return;
      expectArrival(view);
      launchWorldMode('explore', () => undefined);
    });
  }, []);
  const active = enabled && supported;
  const [idle, setIdle] = useState(false);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  // A new canvas for each fresh start, and for each lost context
  const starts = useWorldStarts();
  const [revivals, setRevivals] = useState(0);
  const [lost, setLost] = useState(false);
  const canvasKey = `${starts}-${revivals}`;
  const { mode } = useWorldMode();
  const router = useRouter();
  const booted = useBooted();

  useWorldInputs();
  useModelPrefetch(active);
  useWorldFocus();
  useRoutePreview(active && ready);
  usePageReading(active, routeKey);
  useSkillHover(active && ready);
  useTilt(active && ready, reducedMotion);

  // Navigation requested from inside the canvas (screens, docking): the page
  // being left flies off with the camera, as a clicked link's does
  useEffect(() => {
    const onNavigate = (e: Event) => {
      const href = (e as CustomEvent<string>).detail;
      snapshotPage(href);
      router.push(href);
    };
    window.addEventListener(worldNavigateEvent, onNavigate);
    return () => window.removeEventListener(worldNavigateEvent, onNavigate);
  }, [router]);

  // /projects/<slug> (page or modal) turns that project's screen to the camera
  const slug = projectSlugFromPath(pathname);
  const focusProject = slug ? content.projects.findIndex((p) => p.slug === slug) : -1;

  // html[data-world] switches the 2D station renders on (see .station-fallback)
  useEffect(() => {
    document.documentElement.dataset.world = active ? 'on' : 'off';
  }, [active]);

  // Touring or exploring hides the page (html[data-world-mode]) and takes it
  // out of the tab order and the accessibility tree until you come back
  useEffect(() => {
    const away = active && mode !== 'page';
    document.documentElement.dataset.worldMode = away ? mode : 'page';
    for (const el of document.querySelectorAll('#main-content, .header, .footer')) {
      el.toggleAttribute('inert', away);
    }
  }, [active, mode]);

  // Loaded: a visit soon after skips the progress mark (it's all cached)
  useEffect(() => {
    if (ready) rememberLoaded();
  }, [ready]);

  // The progress mark's first steps: the page is up, then the 3D chunk is on its way
  useEffect(() => {
    reportBoot(idle ? 0.1 : 0.04, idle ? 1 : 0);
  }, [idle]);

  // Leaving explore mode with a world turned off (or unsupported) mid-flight
  useEffect(() => {
    if (!active) worldMode.exit();
  }, [active]);

  // Docking plays a short sequence (clamps close, the camera settles), then
  // opens the station's page; the camera is handed back once it has loaded,
  // so the flight in is one continuous move
  const pendingDock = useRef<string | null>(null);
  const onDockRequest = useCallback(
    (path: string) => {
      if (worldStore.docking) return;
      const open = () => {
        if (path === pathname) {
          worldMode.exit();
          return;
        }
        pendingDock.current = path;
        router.push(path);
      };
      if (reducedMotion || worldMode.get().mode !== 'explore') {
        open();
        return;
      }
      setDocking(path);
      // Leaving free roam mid-sequence (Esc) cancels it
      window.setTimeout(() => {
        if (worldStore.docking === path) open();
      }, dockTime);
    },
    [pathname, reducedMotion, router]
  );
  useEffect(() => {
    if (pendingDock.current === pathname) {
      pendingDock.current = null;
      worldMode.exit();
    }
  }, [pathname]);

  // First mount waits for an idle moment so three.js never competes with first paint
  useEffect(() => {
    if (!active || idle) return;
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setIdle(true), { timeout: 1800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setIdle(true), 300);
    return () => window.clearTimeout(id);
  }, [active, idle]);

  // Switching the world off unmounts the canvas, which frees the GPU context
  const showCanvas = active && idle;
  // Drawing, with everything the first view needs in it (BootScreen decides
  // when): it fades up behind the page, which has been there all along
  const showing = showCanvas && ready && booted;

  // The browser dropped the WebGL context: the canvas hides (the still sky
  // behind it shows) and a new one takes over as soon as the context is back
  const losses = useRef<number[]>([]);
  const reviveTimer = useRef(0);
  const revive = useCallback(() => setRevivals((count) => count + 1), []);
  const onContextLost = useCallback(() => {
    const now = Date.now();
    losses.current = [...losses.current.filter((at) => now - at < lossMemory), now];
    setLost(true);
    setReady(false);
    worldMode.exit();
    dropFlight();
    window.clearTimeout(reviveTimer.current);
    if (losses.current.length > maxLosses) {
      losses.current = [];
      suspendWorld();
      readyBoot();
    } else {
      reviveTimer.current = window.setTimeout(revive, restoreWait);
    }
  }, [revive]);

  // The next canvas starts from nothing: what this one had ready went with it
  useEffect(() => {
    if (!showCanvas) return;
    return () => {
      window.clearTimeout(reviveTimer.current);
      setReady(false);
      setLost(false);
      dropFlight();
    };
  }, [showCanvas, canvasKey]);

  return (
    <>
      <div
        className={`world${showing ? ' world--ready' : ''}${lost ? ' world--lost' : ''}`}
        aria-hidden="true"
      >
        <div className="world__backdrop" />
        {showCanvas && (
          <CanvasBoundary key={canvasKey}>
            <WorldCanvas
              station={stationForPath(pathname)}
              theme={theme}
              reducedMotion={reducedMotion}
              lite={lite}
              content={content}
              focusProject={focusProject}
              onReady={markReady}
              onContextLost={onContextLost}
              onContextRestored={revive}
            />
          </CanvasBoundary>
        )}
        <div className="world__veil" />
      </div>
      <LaunchNotice />
      {showing && <NavRadar />}
      {showing && <WorldTooltip />}
      {showing && <XrayOverlay station={stationForPath(pathname)} />}
      {showing && <TourOverlay captions={content.tour} />}
      {showing && <RoleTour />}
      {showing && <ExploreHud onDockRequest={onDockRequest} cv={content.cv} />}
    </>
  );
}

export default World;
