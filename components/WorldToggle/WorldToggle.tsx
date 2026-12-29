'use client';

import { Glyph } from '@/icons/Glyph';

import { useWorldPreference } from '@/hooks/useWorldPreference';

import 'components/Header/Tool.scss';

/**
 * Lets visitors switch the WebGL world off (battery, motion sensitivity,
 * older GPUs) independently of their OS reduced-motion setting. Persisted;
 * pages fall back to the 2D renders of each station. `row` writes its name
 * and state out, for the menu on narrow screens.
 */
export const WorldToggle = ({ row = false }: { row?: boolean }) => {
  const { enabled, supported, setEnabled } = useWorldPreference();
  const on = enabled && supported;
  const title = !supported
    ? '3D effects are unavailable on this device'
    : on
      ? 'Turn 3D effects off'
      : 'Turn 3D effects on';

  return (
    <button
      type="button"
      className={`tool${row ? ' tool--row' : ''}${on ? '' : ' tool--off'}`}
      onClick={() => setEnabled(!enabled)}
      aria-pressed={on}
      aria-label={row ? undefined : '3D effects'}
      title={row ? undefined : title}
      disabled={!supported}
    >
      <span className="tool__icon">
        <Glyph name="world" />
      </span>
      {row && (
        <>
          3D effects
          <span className="tool__state" aria-hidden="true">
            {supported ? (on ? 'On' : 'Off') : 'Unavailable'}
          </span>
        </>
      )}
    </button>
  );
};

export default WorldToggle;
