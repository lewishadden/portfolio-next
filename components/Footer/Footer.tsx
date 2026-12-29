'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useScrollToTop } from '@/hooks/useScrollToTop';
import { Glyph } from '@/icons/Glyph';

import { Footer as FooterProps, NavItem } from '@/types';

import './Footer.scss';

const noopSubscribe = () => () => {};

interface Props {
  footer: FooterProps;
  navItems: NavItem[];
  email: string;
  /** The year the page was prerendered in, which is the year its markup shows */
  builtYear: number;
}

/**
 * Every page's closing view: one full screen where the scene has the frame to
 * itself, with a line, one thing to do and a quiet row of links along the
 * bottom.
 *
 * `data-world-section="closing"` marks it for the 3D world: how far it has
 * come into the frame is worldStore.closing (0..1, usePageReading), which
 * lifts the reading veil and is there for a closing camera pose. While it has
 * most of the frame, html[data-closing] is set and the margin's floating
 * controls step aside; once it has all of it ("full"), so does the header's
 * shade, as no copy is left to pass under the bar.
 */
export const Footer = ({ footer, navItems, email, builtYear }: Props) => {
  const { social, name, cta } = footer;
  const ref = useRef<HTMLElement>(null);
  const onContact = usePathname() === cta?.url;
  const scrollToTop = useScrollToTop();
  // The copyright year hydrates as the one in the prerendered markup, then
  // becomes the visitor's. Reading the clock while rendering mismatched on
  // every page from New Year until the next deploy
  const year = useSyncExternalStore(
    noopSubscribe,
    () => Math.max(builtYear, new Date().getFullYear()),
    () => builtYear
  );

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    // How far down the screen its top still is, 0..1, that counts as each
    const stages = [
      { by: 0.66, value: '' },
      { by: 0.12, value: 'full' },
    ];
    const reached = new Set<string>();
    const observers = stages.map(({ by, value }) => {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) reached.add(value);
          else reached.delete(value);
          if (reached.size) root.dataset.closing = reached.has('full') ? 'full' : '';
          else delete root.dataset.closing;
        },
        { rootMargin: `0px 0px -${Math.round((1 - by) * 100)}% 0px` }
      );
      observer.observe(el);
      return observer;
    });
    return () => {
      observers.forEach((observer) => observer.disconnect());
      delete root.dataset.closing;
    };
  }, []);

  return (
    <footer className="footer" ref={ref} data-world-section="closing">
      {cta && (
        <div className="footer__cta">
          <h2 className="footer__line">
            {cta.text} {cta.accent}
          </h2>
          {/* On the contact page itself, straight to an email */}
          {onContact ? (
            <a href={`mailto:${email}`} className="btn btn--primary">
              {cta.emailAction}
              <Glyph name="arrow" size={18} />
            </a>
          ) : (
            <Link href={cta.url} className="btn btn--primary">
              {cta.action}
              <Glyph name="arrow" size={18} />
            </Link>
          )}
        </div>
      )}

      <div className="footer__row">
        <nav aria-label="Footer navigation">
          <ul className="footer__links">
            {navItems.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} className="footer__link">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ul className="footer__links footer__links--away">
          {social.map((network) => (
            <li key={network.name}>
              <a
                href={network.url}
                target="_blank"
                rel="noopener noreferrer"
                className="footer__link"
              >
                {network.name}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
        <button type="button" className="footer__link footer__top" onClick={scrollToTop}>
          Back to top
        </button>
        <p className="footer__copy">
          &copy; {year} {name}
        </p>
      </div>
    </footer>
  );
};

export default Footer;
