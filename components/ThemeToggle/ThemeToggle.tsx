'use client';

import { emitCue } from 'components/World/worldStore';
import { useTheme } from 'contexts/ThemeContext';
import { Glyph } from '@/icons/Glyph';

import 'components/Header/Tool.scss';

export const ThemeToggle = ({ row = false }: { row?: boolean }) => {
  const { theme, toggleTheme } = useTheme();
  const light = theme === 'light';
  const action = `Switch to ${light ? 'dark' : 'light'} mode`;

  return (
    <button
      onClick={() => {
        toggleTheme();
        emitCue('theme');
      }}
      className={`tool${row ? ' tool--row' : ''}`}
      aria-label={row ? undefined : action}
      title={row ? undefined : action}
      type="button"
      role="switch"
      aria-checked={light}
    >
      <span className="tool__icon">
        <Glyph name={light ? 'sun' : 'moon'} />
      </span>
      {row && (
        <>
          Light mode
          <span className="tool__state" aria-hidden="true">
            {light ? 'On' : 'Off'}
          </span>
        </>
      )}
    </button>
  );
};

export default ThemeToggle;
