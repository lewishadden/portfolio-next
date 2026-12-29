'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { commandPalette } from 'components/CommandPalette/CommandPalette';
import { ThemeToggle } from 'components/ThemeToggle/ThemeToggle';
import { WorldToggle } from 'components/WorldToggle/WorldToggle';
import { SoundToggle } from 'components/Sound/SoundToggle';
import { HeaderMark } from 'components/BrandMark/HeaderMark';
import { MobileMenu } from 'components/MobileMenu/MobileMenu';
import { RoamButton } from 'components/RoamButton/RoamButton';
import { Glyph } from '@/icons/Glyph';

import { NavCourse } from './NavCourse';

import { Header as HeaderProps, NavItem } from '@/types';

import './Header.scss';

/**
 * The bar across the top of every page: the mark, the pages on their course
 * line (NavCourse), the site's controls in one quiet group and a way to say
 * hello. It sits straight on the scene with no surface of its own; a soft
 * shade comes up behind it once copy scrolls under it. On narrow screens it
 * is the mark and the menu, which has everything else.
 */
export const Header = ({ header, navItems }: { header: HeaderProps; navItems: NavItem[] }) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMenu = useCallback(() => setMobileOpen(false), []);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.documentElement.classList.add('menu-open');
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.documentElement.classList.remove('menu-open');
    };
  }, [mobileOpen]);

  return (
    <>
      <div className={`header-shade${scrolled ? ' header-shade--on' : ''}`} aria-hidden="true" />
      <header className={`header${mobileOpen ? ' header--open' : ''}`}>
        <nav className="header__bar" aria-label="Main navigation">
          <Link href={header.home.href} className="header__logo" aria-label={header.home.ariaLabel}>
            <HeaderMark className="header__logo-mark" />
          </Link>

          <div className="header__pages">
            <NavCourse items={navItems} pathname={pathname} />
          </div>

          <div className="header__tools" role="group" aria-label="Site controls">
            <button
              type="button"
              className="tool"
              onClick={commandPalette.open}
              aria-label="Open command palette"
              aria-keyshortcuts="Meta+K Control+K"
              title="Search and commands (⌘K / Ctrl+K)"
            >
              <Glyph name="search" />
            </button>
            <RoamButton place="bar" />
            <WorldToggle />
            <SoundToggle />
            <ThemeToggle />
          </div>

          <Link href="/contact" className="header__cta">
            Let&rsquo;s talk
          </Link>

          <button
            className="header__burger"
            onClick={() => setMobileOpen((p) => !p)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            type="button"
          >
            <span />
            <span />
          </button>
        </nav>
      </header>
      <MobileMenu open={mobileOpen} navItems={navItems} onClose={closeMenu} />
    </>
  );
};

export default Header;
