'use client';

import { useSyncExternalStore } from 'react';

import { launchWorldMode } from 'components/World/worldMode';

import { useWorldPreference } from '@/hooks/useWorldPreference';

import type { TourStop } from 'components/World/worldMode';

const never = () => () => {};

/**
 * Starts the tour of this page's evidence. In the server's HTML too, so
 * nothing moves when it can be used, but out of sight until then (and gone
 * without JavaScript, or where the world can't run)
 */
export function TourButton({ stops, text }: { stops: TourStop[]; text: string }) {
  const { supported, setEnabled } = useWorldPreference();
  const running = useSyncExternalStore(
    never,
    () => true,
    () => false
  );
  if (running && !supported) return null;
  return (
    <button
      type="button"
      className="btn btn--primary for-role__tour"
      onClick={() => launchWorldMode('tour', () => setEnabled(true), stops)}
    >
      <span>{text}</span>
    </button>
  );
}
