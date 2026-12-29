'use client';

import { launchWorldMode } from 'components/World/worldMode';

import { useWorldPreference } from '@/hooks/useWorldPreference';

/** Starts the guided tour of the 3D world. Nothing where WebGL is unavailable */
export function TourLink({ className }: { className?: string }) {
  const { supported, setEnabled } = useWorldPreference();
  if (!supported) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() => launchWorldMode('tour', () => setEnabled(true))}
    >
      Take the tour
    </button>
  );
}

export default TourLink;
