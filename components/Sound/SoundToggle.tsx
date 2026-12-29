'use client';

import { Glyph } from '@/icons/Glyph';

import { useSound } from './sound';

import 'components/Header/Tool.scss';

/**
 * Sound on or off (off by default). The click that turns it on is what
 * lets the browser start audio; the choice is remembered (see sound.ts).
 */
export const SoundToggle = ({ row = false }: { row?: boolean }) => {
  const { on, setSound } = useSound();
  return (
    <button
      type="button"
      className={`tool${row ? ' tool--row' : ''}`}
      onClick={() => setSound(!on)}
      aria-pressed={on}
      aria-label={row ? undefined : 'Sound'}
      title={row ? undefined : on ? 'Turn sound off' : 'Turn sound on'}
    >
      <span className="tool__icon">
        <Glyph name={on ? 'sound' : 'mute'} />
      </span>
      {row && (
        <>
          Sound
          <span className="tool__state" aria-hidden="true">
            {on ? 'On' : 'Off'}
          </span>
        </>
      )}
    </button>
  );
};

export default SoundToggle;
