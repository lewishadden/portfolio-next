'use client';

import { useSyncExternalStore } from 'react';
import { Icon } from '@iconify/react';
import Link from 'next/link';

import Magnet from 'components/Magnet/Magnet';
import { Reveal } from 'components/Motion/Reveal';
import { ScrambleText } from 'components/Motion/ScrambleText';

import { Footer as FooterProps, NavItem } from '@/types';

import './Footer.scss';

const noopSubscribe = () => () => {};

interface Props {
  footer: FooterProps;
  navItems: NavItem[];
  /** The year the page was prerendered in, which is the year its markup shows */
  builtYear: number;
}

export const Footer = ({ footer, navItems, builtYear }: Props) => {
  const { tagline, social, name, home, connectText, navigateText, builtWith, cta, version } =
    footer;
  // The copyright year hydrates as the one in the prerendered markup, then
  // becomes the visitor's. Reading the clock while rendering mismatched on
  // every page from New Year until the next deploy
  const year = useSyncExternalStore(
    noopSubscribe,
    () => Math.max(builtYear, new Date().getFullYear()),
    () => builtYear
  );

  return (
    <footer className="footer">
      {cta && (
        <Reveal className="footer__cta">
          <p className="footer__cta-eyebrow">
            <span className="footer__cta-line" aria-hidden="true" />
            <ScrambleText text={cta.pretext} />
          </p>
          <Link href={cta.url} className="footer__cta-link">
            <span className="footer__cta-title">
              {cta.text} <span className="text-gradient">{cta.accent}</span>
            </span>
            <span className="footer__cta-orb" aria-hidden="true">
              <span className="footer__cta-orb-ring" />
              <Icon icon="ph:arrow-up-right-bold" className="footer__cta-arrow" />
            </span>
          </Link>
        </Reveal>
      )}

      <div className="footer__inner">
        <div className="footer__brand">
          <Link href={home.url} className="footer__logo" aria-label={home.ariaLabel}>
            {home.text}
            <span className="footer__logo-dot" aria-hidden="true" />
          </Link>
          <p className="footer__tagline">{tagline}</p>
        </div>

        <nav aria-label="Footer navigation" className="footer__col">
          <h2 className="footer__col-title">{navigateText}</h2>
          <ul className="footer__nav-list">
            {navItems.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="footer__nav-link">
                  <ScrambleText text={item.label} hover trigger="none" duration={400} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="footer__col">
          <h2 className="footer__col-title">{connectText}</h2>
          <ul className="footer__social-list">
            {social.map((network) => (
              <li key={network.name}>
                <Magnet strength={0.25}>
                  <Link
                    href={network.url}
                    prefetch={false}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="footer__social-link"
                  >
                    <Icon icon={network.class} aria-hidden="true" />
                    <span>{network.name}</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </Link>
                </Magnet>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="footer__bottom">
        <p className="footer__copy">
          &copy; {year} {name}
          <span className="footer__version">{version}</span>
        </p>
        <p className="footer__built">
          {builtWith.pretext}
          <Icon icon={builtWith.icon} className="footer__heart" aria-hidden="true" />
          <span className="sr-only">love</span>
          {builtWith.posttext}
        </p>
      </div>
    </footer>
  );
};

export default Footer;
