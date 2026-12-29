'use client';

import { launchWorldMode } from 'components/World/worldMode';

import { useWorldPreference } from '@/hooks/useWorldPreference';

import './WorldLaunch.scss';

/**
 * Home hero shortcuts into the 3D world: the guided tour, or free flight.
 * Hidden where WebGL is unavailable; switches the world on first if needed.
 */
export function WorldLaunch() {
  const { supported, setEnabled } = useWorldPreference();
  if (!supported) return null;
  const enable = () => setEnabled(true);
  return (
    <div className="world-launch" role="group" aria-label="3D world">
      <button
        type="button"
        className="world-launch__btn"
        onClick={() => launchWorldMode('tour', enable)}
      >
        Take the tour
      </button>
      <button
        type="button"
        className="world-launch__btn"
        onClick={() => launchWorldMode('explore', enable)}
      >
        Explore freely
      </button>
    </div>
  );
}

export default WorldLaunch;
