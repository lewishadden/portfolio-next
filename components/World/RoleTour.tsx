'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@iconify/react';

import { useTheme } from '@/contexts/ThemeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';

import { onTourArrival } from './tourFocus';
import { useWorldMode, worldMode } from './worldMode';

import type { CSSProperties, MouseEvent } from 'react';
import type { TourStop } from './worldMode';

import './RoleTour.scss';

/** The whole tour takes about this long (seconds), getting there included */
const length = 120;
const travel = 5;
/** Time at each stop, however many there are: long enough to read, short of a wait */
const dwellFor = (stops: number) => Math.min(20, Math.max(10, length / stops - travel));
/** Carry on if no word comes of the camera arriving (ms) */
const arrivalFallback = 12_000;

/** Away in another tab, nobody is watching */
function useTabHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const look = () => setHidden(document.hidden);
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return hidden;
}

/** Whether the camera has reached this stop yet */
function useArrived(at: number) {
  const [reached, setReached] = useState(-1);
  useEffect(() => {
    const land = () => setReached(at);
    const stop = onTourArrival(land);
    const fallback = window.setTimeout(land, arrivalFallback);
    return () => {
      stop();
      window.clearTimeout(fallback);
    };
  }, [at]);
  return reached === at;
}

/** Moves on once the stop has had its time, counting only while `running` */
function useCountdown(at: number, dwell: number, running: boolean) {
  const left = useRef(0);
  useEffect(() => {
    left.current = dwell * 1000;
  }, [at, dwell]);
  useEffect(() => {
    if (!running) return;
    const began = performance.now();
    const timer = window.setTimeout(worldMode.advanceTour, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (performance.now() - began));
    };
  }, [at, running]);
}

/** Takes keyboard focus for the tour, and gives it back to whatever started it */
function useBorrowedFocus() {
  const panel = useRef<HTMLDivElement>(null);
  const from = useRef<Element | null>(null);
  useEffect(() => {
    from.current ??= document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      const back = from.current;
      // Once World has let the page out of `inert`
      window.setTimeout(() => {
        const free = document.activeElement === document.body || !document.activeElement;
        if (free && back instanceof HTMLElement && back.isConnected)
          back.focus({ preventScroll: true });
      }, 60);
    };
  }, []);
  return panel;
}

const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** Previous, next and pause on the keyboard, wherever focus is; Escape leaves */
function useTourKeys(togglePause: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The command palette (and anything else that opens over the tour) has its own keys
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target instanceof Element ? e.target : null;
      if (e.key === 'Escape') worldMode.exit();
      else if (e.key === 'ArrowRight') worldMode.advanceTour();
      else if (e.key === 'ArrowLeft') worldMode.retreatTour();
      // On a button or a link, Space is that button's
      else if (e.key === ' ' && !e.repeat && !target?.closest('a, button')) togglePause();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause]);
}

/**
 * A tour made for one visitor (/for/<company>): it flies to each piece of
 * evidence and says what it is, set like the pages' own copy rather than on
 * a card. It moves on by itself, can be paused, and goes back as well as on;
 * where less motion is asked for it waits to be told. It never leaves the
 * page it started from, so ending it is arriving back there.
 */
function Tour({ stops, at }: { stops: readonly TourStop[]; at: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const still = useReducedMotion();
  const { theme } = useTheme();
  const [paused, setPaused] = useState(still);
  const togglePause = useCallback(() => setPaused((on) => !on), []);
  const [leavingFor, setLeavingFor] = useState('');
  const dwell = dwellFor(stops.length);
  const arrived = useArrived(at);
  const away = useTabHidden();
  const running = arrived && !paused && !away && !leavingFor;
  useCountdown(at, dwell, running);
  useTourKeys(togglePause);
  const panel = useBorrowedFocus();

  // The page opens first and the tour lets go once it has: the camera is
  // there already, so it settles in rather than setting off for home
  useEffect(() => {
    if (leavingFor && leavingFor === pathname) worldMode.exit();
  }, [leavingFor, pathname]);

  const { station, label, title, text, link } = stops[at];
  const last = at === stops.length - 1;
  const visit = (e: MouseEvent) => {
    if (link.file || !plainClick(e)) return;
    e.preventDefault();
    setLeavingFor(link.href.split('#')[0]);
    router.push(link.href);
  };

  return (
    <div
      ref={panel}
      className="role-tour"
      // Each stop in its own station's colours, as its page would be
      data-theme={theme}
      data-station={station}
      role="region"
      aria-label="Tour for your role"
      aria-describedby="role-tour-caption"
      tabIndex={-1}
    >
      <div className="role-tour__panel">
        <div id="role-tour-caption" aria-live="polite" aria-atomic="true">
          <div key={at} className="role-tour__caption">
            <p className="role-tour__label">
              <span className="role-tour__count">
                {at + 1} of {stops.length}
              </span>
              <span className="sr-only">: </span>
              <span>{label}</span>
            </p>
            <h2 className="role-tour__title">{title}</h2>
            <p className="role-tour__text">{text}</p>
          </div>
        </div>
        <a
          href={link.href}
          className="role-tour__link"
          onClick={visit}
          {...(link.file && { target: '_blank', rel: 'noopener' })}
        >
          {link.text}
          {link.file && <span className="sr-only"> (PDF, opens in a new tab)</span>}
        </a>

        <span className="role-tour__bar" aria-hidden="true">
          <span
            key={at}
            className={`role-tour__fill${arrived ? ' role-tour__fill--run' : ''}`}
            style={
              {
                '--dwell': `${dwell}s`,
                animationPlayState: running ? 'running' : 'paused',
              } as CSSProperties
            }
          />
        </span>

        <div className="role-tour__actions">
          <button
            type="button"
            className="role-tour__key"
            onClick={worldMode.retreatTour}
            aria-disabled={at === 0}
            aria-keyshortcuts="ArrowLeft"
            aria-label="Previous"
          >
            <Icon icon="ph:arrow-left-bold" width={18} height={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="role-tour__key"
            onClick={togglePause}
            aria-label={paused ? 'Resume' : 'Pause'}
            aria-keyshortcuts="Space"
          >
            <Icon
              icon={paused ? 'ph:play-fill' : 'ph:pause-fill'}
              width={18}
              height={18}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className="btn btn--primary role-tour__next"
            onClick={worldMode.advanceTour}
            aria-keyshortcuts="ArrowRight"
          >
            <span>{last ? 'Finish' : 'Next'}</span>
            {!last && <Icon icon="ph:arrow-right-bold" width={16} height={16} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="role-tour__exit"
            onClick={worldMode.exit}
            aria-keyshortcuts="Escape"
          >
            Leave the tour
          </button>
        </div>
      </div>
    </div>
  );
}

export function RoleTour() {
  const { mode, route, tourStop } = useWorldMode();
  if (mode !== 'tour' || !route) return null;
  return <Tour stops={route} at={tourStop} />;
}
