'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLenis } from 'lenis/react';

import { commandPalette } from 'components/CommandPalette/CommandPalette';
import { RoamButton } from 'components/RoamButton/RoamButton';
import { SoundToggle } from 'components/Sound/SoundToggle';
import { ThemeToggle } from 'components/ThemeToggle/ThemeToggle';
import { WorldToggle } from 'components/WorldToggle/WorldToggle';
import { rangeBetween } from 'components/World/range';
import { stationForPath, stationNames } from 'components/World/routes';
import { Glyph } from '@/icons/Glyph';

import { useFocusTrap } from '@/hooks/useFocusTrap';

import type { CSSProperties } from 'react';
import type { NavItem } from '@/types';

import './MobileMenu.scss';

/**
 * The navigation menu on narrow screens, opened from the header's menu
 * button. It sits under the header, so the bar and its close button stay on
 * top. Opening it clears the page's copy away (MobileMenu.scss) and sets the
 * pages out over the live scene: each with the craft it is docked at and how
 * far off it is. The site's controls follow, written out.
 */
export function MobileMenu({
  open,
  navItems,
  onClose,
}: {
  open: boolean;
  navItems: NavItem[];
  onClose: () => void;
}) {
  const pathname = usePathname();
  const menuRef = useFocusTrap<HTMLDivElement>(open);
  const lenis = useLenis();

  // The page under the menu holds still
  useEffect(() => {
    if (!open || !lenis) return;
    lenis.stop();
    return () => lenis.start();
  }, [open, lenis]);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div
      id="mobile-menu"
      ref={menuRef}
      className="mobile-menu"
      data-open={open || undefined}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="mobile-menu__body" data-lenis-prevent>
        <ul className="mobile-menu__links">
          {navItems.map(({ href, label }, i) => {
            const active = isActive(href);
            return (
              <li key={href} className="mobile-menu__item" style={{ '--i': i } as CSSProperties}>
                <Link
                  href={href}
                  className="mobile-menu__link"
                  aria-current={active ? 'page' : undefined}
                  onClick={onClose}
                >
                  <span className="mobile-menu__label">{label}</span>
                  <span className="mobile-menu__craft" aria-hidden="true">
                    {active ? 'You are here' : stationNames[stationForPath(href)].craft}
                  </span>
                  <span className="mobile-menu__range" aria-hidden="true">
                    {active ? '' : `${rangeBetween(pathname, href)} km`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div
          className="mobile-menu__tools mobile-menu__item"
          role="group"
          aria-label="Site controls"
          style={{ '--i': navItems.length } as CSSProperties}
        >
          <button
            type="button"
            className="tool tool--row"
            onClick={() => {
              onClose();
              commandPalette.open();
            }}
          >
            <span className="tool__icon">
              <Glyph name="search" />
            </span>
            Search
          </button>
          <RoamButton place="menu" onLaunch={onClose} />
          <WorldToggle row />
          <SoundToggle row />
          <ThemeToggle row />
        </div>
      </div>
    </div>
  );
}

export default MobileMenu;
