'use client';

import { useCallback, useEffect, useRef } from 'react';

import { restartWorld } from '@/hooks/useWorldPreference';

import { cancelLaunch, launchWorldMode, useWorldLaunch } from './worldMode';

import type { WorldLaunch } from './worldMode';

import './LaunchNotice.scss';

const names: Record<WorldLaunch['mode'], string> = { tour: 'The tour', explore: 'Free roam' };

function message({ mode, status }: WorldLaunch): { title: string; detail: string } {
  const name = names[mode];
  switch (status) {
    case 'waiting':
      return { title: 'Starting the 3D world', detail: `${name} begins as soon as it is ready.` };
    case 'slow':
      return {
        title: 'The 3D world is still loading',
        detail: `It is taking longer than usual. ${name} begins as soon as it is ready.`,
      };
    case 'late':
      return {
        title: 'The 3D world has not loaded yet',
        detail: `The connection may be slow. ${name} still begins if it gets there, or you can start it again.`,
      };
    case 'failed':
      return {
        title: 'The 3D world could not start',
        detail: `The connection or this device's graphics may have stopped it, so ${name[0].toLowerCase()}${name.slice(1)} cannot begin.`,
      };
  }
}

/**
 * The tour or free roam was asked for before the world was ready: what is
 * happening, said on screen and to screen readers, with a way out while it
 * waits and another go when it is late or fails (launchWorldMode).
 */
export function LaunchNotice() {
  const launch = useWorldLaunch();
  const dismissRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  /** What had the focus when it was asked for: it goes back there */
  const askedFrom = useRef<Element | null>(null);
  const showing = launch !== null;
  const stuck = launch?.status === 'late' || launch?.status === 'failed';

  useEffect(() => {
    if (showing) askedFrom.current = document.activeElement;
  }, [showing]);

  // The buttons that ask for the world go when it is unavailable: don't lose the visitor's place
  useEffect(() => {
    if (stuck && document.activeElement === document.body) {
      retryRef.current?.focus({ preventScroll: true });
    }
  }, [stuck]);

  const dismiss = useCallback(() => {
    cancelLaunch();
    const from = askedFrom.current;
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  }, []);

  const retry = () => {
    if (!launch) return;
    // "Try again" goes while it tries
    dismissRef.current?.focus({ preventScroll: true });
    launchWorldMode(launch.mode, restartWorld, launch.route);
  };

  const text = launch && message(launch);

  return (
    <div className={`launch-notice${showing ? ' launch-notice--on' : ''}`}>
      {showing && !stuck && <span className="launch-notice__spinner" aria-hidden="true" />}
      {/* Always in the page: a live region only speaks for what changes inside it */}
      <div className="launch-notice__text" role="status">
        {text && (
          <>
            <strong>{text.title}.</strong> <span>{text.detail}</span>
          </>
        )}
      </div>
      {showing && (
        <div className="launch-notice__actions">
          {stuck && (
            <button
              key="retry"
              ref={retryRef}
              type="button"
              className="launch-notice__btn launch-notice__btn--retry"
              onClick={retry}
            >
              Try again
            </button>
          )}
          <button
            key="dismiss"
            ref={dismissRef}
            type="button"
            className="launch-notice__btn"
            onClick={dismiss}
          >
            {stuck ? 'Close' : 'Cancel'}
          </button>
        </div>
      )}
    </div>
  );
}
