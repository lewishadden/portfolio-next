'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useLenis } from 'lenis/react';

import { whenBooted } from '@/components/World/boot';
import { focusOnPage, onFlight, worldFocusEvent, worldStore } from '@/components/World/worldStore';

/** "#role-2" → "role:2", "#skill-Next.js" → "skill:Next.js": an address can name what a page element stands for */
function targetInHash() {
  const [, kind, name] = /^#(role|skill)-(.+)$/.exec(window.location.hash) ?? [];
  try {
    return kind && `${kind}:${decodeURIComponent(name)}`;
  } catch {
    // Not an address this site wrote
    return undefined;
  }
}

/** Any other "#name" is an element's id, as anywhere: PageTransition opens every page at its top */
const elementInHash = () =>
  document.querySelector<HTMLElement>(
    `#main-content #${CSS.escape(window.location.hash.slice(1))}`
  );

/**
 * Clicking a skill badge or a role's pod in 3D brings the matching page
 * element (data-world-target="skill:React", "role:2", …) into view and
 * pulses it, so the world and the page read as one. So does arriving by a
 * link that names one (/experience#role-2), once the camera is there.
 */
export function useWorldFocus() {
  const lenis = useLenis();
  const pathname = usePathname();

  useEffect(() => {
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const target = document.querySelector<HTMLElement>(`[data-world-target="${CSS.escape(id)}"]`);
      if (!target) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Worked out from where the page is, not where Lenis last heard it was: a
      // click straight after a scroll would otherwise land short of the target
      const top = window.scrollY + target.getBoundingClientRect().top - window.innerHeight / 3;
      if (lenis) lenis.scrollTo(top, { immediate: reduce });
      else target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      target.classList.remove('world-ping');
      // Restart the pulse even if it is already running
      void target.offsetWidth;
      target.classList.add('world-ping');
      window.setTimeout(() => target.classList.remove('world-ping'), 2400);
    };
    window.addEventListener(worldFocusEvent, onFocus);
    return () => window.removeEventListener(worldFocusEvent, onFocus);
  }, [lenis]);

  useEffect(() => {
    const target = targetInHash();
    if (window.location.hash.length < 2 || (!target && !elementInHash())) return;
    const show = () => {
      if (target) focusOnPage(target);
      else elementInHash()?.scrollIntoView({ block: 'center', behavior: 'instant' });
    };
    let timer = 0;
    // Once the page's own arrival (it opens at the top) has settled
    const go = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(show, 500);
    };
    const stops = [
      onFlight((event) => event === 'approach' && go()),
      whenBooted(() => {
        // The camera sets off a frame after the route changes; nothing flies on a page load
        timer = window.setTimeout(() => !worldStore.flight.active && go(), 100);
      }),
    ];
    return () => {
      window.clearTimeout(timer);
      stops.forEach((stop) => stop?.());
    };
  }, [pathname]);
}
