'use client';

import { Icon } from '@iconify/react';

import type { ButtonHTMLAttributes } from 'react';

/** Opens a project's real site where its screenshots are (LiveSite). It needs JavaScript, so it only shows with it */
export function LiveSiteButton({
  name,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { name: string }) {
  return (
    <button
      type="button"
      className={`live-site-button ${className}`}
      aria-haspopup="dialog"
      aria-label={`Use the live site: ${name}`}
      {...props}
    >
      <Icon icon="ph:power-bold" width={16} height={16} aria-hidden="true" />
      <span>Use the live site</span>
    </button>
  );
}

export default LiveSiteButton;
