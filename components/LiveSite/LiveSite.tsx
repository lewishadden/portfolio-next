'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';

import {
  liveBar,
  liveScreen,
  liveSiteRect,
  onFrontScreen,
  setLiveScreen,
} from 'components/World/liveScreen';

import { useScrollLock } from '@/hooks/useScrollLock';

import type { CSSProperties } from 'react';
import type { ScreenRect } from 'components/World/liveScreen';

import './LiveSite.scss';

export interface LiveSiteProps {
  /** The project's name, for labels */
  name: string;
  url: string;
  /** Its position in the projects list: the 3D screen that comes forward */
  index: number;
  onClose: () => void;
}

/** `https://www.example.com/path` → `example.com` */
const siteHost = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** Longest the site gets to load, and the 3D screen to come forward (ms) */
const loadLimit = 20_000;
const screenLimit = 2600;

/**
 * What a site may do in here: run, submit its forms and open its links in
 * new tabs, but never move the page it sits in. It keeps its own origin,
 * which is not this one
 */
const sandbox =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';

/** Room for a screen with the world round it (isWideViewport in stations.ts); below that it fills the window */
const roomy = () => window.innerWidth >= 900 && window.innerWidth / window.innerHeight > 1.1;
/** The 3D world is up and showing, so its screen can come forward */
const worldShowing = () =>
  document.documentElement.dataset.world === 'on' && !!document.querySelector('.world--ready');

/** How the site is held: on the project's 3D screen, in a flat frame, or filling a small window */
type Mount = 'screen' | 'frame' | 'full';

function measure(world: boolean): { mount: Mount; rect: ScreenRect } {
  const box = document.documentElement;
  const rect = liveSiteRect(box.clientWidth, window.innerHeight);
  return { mount: roomy() ? (world ? 'screen' : 'frame') : 'full', rect };
}

/** Everything else on the page steps out of reach while the dialog is up */
function setAside(root: HTMLElement) {
  const others = [...document.body.children].filter(
    (el) => el !== root && !el.hasAttribute('inert') && !(el instanceof HTMLScriptElement)
  );
  others.forEach((el) => el.setAttribute('inert', ''));
  return () => others.forEach((el) => el.removeAttribute('inert'));
}

/**
 * A project's real site, usable where its screenshots were. With the 3D
 * world showing, the project's screen comes forward on its arm and the site
 * is laid exactly over its display; without it (or on a phone) the site
 * gets a frame of its own. Nothing is fetched from it before this mounts,
 * which is the visitor asking for it.
 */
export function LiveSite({ name, url, index, onClose }: LiveSiteProps) {
  const host = siteHost(url);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [world, setWorld] = useState(worldShowing);
  const [{ mount, rect }, setPlace] = useState(() => measure(world));
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  // The 3D screen is where the site goes, and still
  const [arrived, setArrived] = useState(mount !== 'screen');

  useScrollLock();

  // Out of the way: the page fades (LiveSite.scss) and can't be reached
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const opener = document.activeElement;
    const restore = setAside(root);
    document.documentElement.dataset.liveSite = '';
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      delete document.documentElement.dataset.liveSite;
      restore();
      // Back to the button that opened it, without scrolling to it
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  // The project's 3D screen comes forward, and goes back afterwards
  useEffect(() => {
    if (mount !== 'screen') return;
    const root = rootRef.current;
    const check = () => {
      const { front } = liveScreen;
      if (front.index !== index || !front.settled) return;
      setArrived(true);
      // Where the world has the display, to check the site against (projects.spec.ts)
      if (root) root.dataset.display = JSON.stringify(front.rect);
    };
    const stop = onFrontScreen(check);
    setLiveScreen(index);
    // The world lost its context, or never got there: a flat frame does as well
    const giveUp = window.setTimeout(() => {
      if (liveScreen.front.index === index && liveScreen.front.settled) return;
      setWorld(false);
      setPlace(measure(false));
      setArrived(true);
    }, screenLimit);
    return () => {
      stop();
      window.clearTimeout(giveUp);
      setLiveScreen(-1);
    };
  }, [mount, index]);

  useEffect(() => {
    const onResize = () => {
      const next = measure(world);
      setPlace(next);
      if (next.mount !== 'screen') setArrived(true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [world]);

  // A frame never says that its site could not be reached (the browser's own
  // error page counts as loaded), so ask for the page alongside it
  useEffect(() => {
    const request = new AbortController();
    fetch(url, {
      method: 'HEAD',
      mode: 'no-cors',
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
      signal: request.signal,
    }).catch(() => {
      if (!request.signal.aborted) setState('failed');
    });
    return () => request.abort();
  }, [url, attempt]);
  useEffect(() => {
    if (state !== 'loading') return;
    const limit = window.setTimeout(() => setState('failed'), loadLimit);
    return () => window.clearTimeout(limit);
  }, [state, attempt]);

  // Keys belong to the dialog while it is up: Escape closes it (and only it,
  // not a project's dialog underneath), Tab goes round it. Inside the site
  // they are the site's, and never reach this page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const retry = useCallback(() => {
    setState('loading');
    setAttempt((n) => n + 1);
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  const focusLast = () => (frameRef.current ?? closeRef.current)?.focus({ preventScroll: true });
  const focusFirst = () =>
    rootRef.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });

  const shown = arrived && state === 'ready';
  const status =
    state === 'failed'
      ? `${host} could not load here`
      : shown
        ? `${name}: the live site is ready`
        : `Loading ${host}`;

  return createPortal(
    <div
      ref={rootRef}
      className={`live-site live-site--${mount}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${name}: live site`}
      data-state={state}
      data-arrived={arrived ? '' : undefined}
      data-lenis-prevent
      style={
        {
          '--x': `${rect.x}px`,
          '--y': `${rect.y}px`,
          '--w': `${rect.width}px`,
          '--h': `${rect.height}px`,
          '--bar-h': `${liveBar.height}px`,
          '--bar-gap': `${liveBar.gap}px`,
        } as CSSProperties
      }
      // Space round the screen closes it, like any dialog's backdrop
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Tab past either end comes back round; out of the site it lands here too */}
      <span tabIndex={0} onFocus={focusLast} />

      <div className="live-site__bar">
        <span className="live-site__lamp" aria-hidden="true" />
        <span className="live-site__host">{host}</span>
        <a
          className="live-site__action"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${host} in a new tab`}
        >
          <span className="live-site__label">Open in a new tab</span>
          <Icon icon="ph:arrow-up-right-bold" width={14} height={14} aria-hidden="true" />
        </a>
        <button
          ref={closeRef}
          type="button"
          className="live-site__action live-site__close"
          onClick={onClose}
          aria-label="Close the live site"
        >
          <span className="live-site__label">Close</span>
          <Icon icon="ph:x-bold" width={15} height={15} aria-hidden="true" />
        </button>
      </div>

      <div className="live-site__display">
        {state !== 'failed' && (
          <iframe
            key={attempt}
            ref={frameRef}
            className="live-site__frame"
            src={url}
            title={`${name}: ${host}`}
            sandbox={sandbox}
            referrerPolicy="strict-origin"
            onLoad={() => setState((now) => (now === 'loading' ? 'ready' : now))}
            tabIndex={shown ? undefined : -1}
          />
        )}
        {!shown && state !== 'failed' && (
          <p className="live-site__wait" aria-hidden="true">
            <span>Connecting to {host}</span>
            <span className="live-site__line" />
          </p>
        )}
        {state === 'failed' && (
          <div className="live-site__failed">
            <p>
              <b>{host}</b> could not load here.
            </p>
            <p className="live-site__failed-hint">
              It may be down, or your connection may be. Its own tab might still work.
            </p>
            <div className="live-site__failed-actions">
              <button type="button" className="btn btn--ghost" onClick={retry}>
                <Icon icon="ph:arrow-clockwise-bold" width={16} height={16} aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="sr-only" role="status">
        {status}
      </p>
      <span tabIndex={0} onFocus={focusFirst} />
    </div>,
    document.body
  );
}

export default LiveSite;
