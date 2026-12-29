'use client';

import { launchWorldMode, useWorldMode, worldMode } from 'components/World/worldMode';
import { Glyph } from '@/icons/Glyph';

import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useWorldPreference } from '@/hooks/useWorldPreference';

import './RoamButton.scss';

/**
 * Free roam: hands the camera to the visitor, switching the 3D world on first
 * if needed. One control in three places, so it never sits over the page's
 * copy at any width; the styles show the one that fits:
 *
 * - `margin`: wide screens, an icon in the empty margin beside the content
 *   column, its name sliding out when pointed at or focused. It steps aside
 *   for the page's closing view, and becomes the way back while flying.
 * - `bar`: narrower desktops and tablets, where there is no margin to speak
 *   of: one of the header's controls.
 * - `menu`: phones: a row in the menu.
 *
 * Gone where WebGL is unavailable, during the guided tour, and in free flight
 * on touch screens, where the flight pad needs the corner.
 */
export function RoamButton({
  place = 'margin',
  onLaunch,
}: {
  place?: 'margin' | 'bar' | 'menu';
  /** Called as it sets off (the menu closes itself) */
  onLaunch?: () => void;
}) {
  const { supported, setEnabled } = useWorldPreference();
  const { mode } = useWorldMode();
  const touch = useMediaQuery('(pointer: coarse)');
  const exploring = mode === 'explore';
  if (!supported) return null;
  const launch = () => {
    onLaunch?.();
    launchWorldMode('explore', () => setEnabled(true));
  };

  if (place === 'menu') {
    return (
      <button type="button" className="tool tool--row" onClick={launch} data-roam="">
        <span className="tool__icon">
          <Glyph name="roam" />
        </span>
        Free roam
      </button>
    );
  }
  if (place === 'bar') {
    return (
      <button
        type="button"
        className="tool roam-bar"
        onClick={launch}
        data-roam=""
        aria-label="Free roam"
        title="Free roam: fly the 3D world"
      >
        <span className="tool__icon">
          <Glyph name="roam" />
        </span>
      </button>
    );
  }

  if (mode === 'tour' || (exploring && touch)) return null;
  return (
    <button
      type="button"
      className={`roam${exploring ? ' roam--on' : ''}`}
      onClick={exploring ? worldMode.exit : launch}
      data-roam=""
    >
      <span className="roam__label">{exploring ? 'Exit free roam' : 'Free roam'}</span>
      <span className="roam__icon">
        <Glyph name={exploring ? 'close' : 'roam'} />
      </span>
    </button>
  );
}

export default RoamButton;
