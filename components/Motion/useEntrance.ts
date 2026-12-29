import { useLayoutEffect, useRef } from 'react';

/** How long an entrance takes, in seconds (Reveal.scss reads the same) */
const duration = 0.8;

/**
 * Plays an element's entrance the first time it scrolls into view. Everything
 * is in the server's HTML at full strength, and what is on screen when the
 * page opens stays that way: only what is still below the fold is held back
 * (html attributes here, styles in Reveal.scss), so nothing a visitor can see
 * ever waits for a script, the 3D world or an animation to be readable.
 *
 * `tail` is how much longer the last of a group's items starts after the
 * first, in seconds.
 */
export function useEntrance<T extends HTMLElement>(delay: number, tail = 0) {
  const ref = useRef<T>(null);
  const time = (delay + tail + duration) * 1000;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.entrance = 'wait';
    let done = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        el.dataset.entrance = 'play';
        // Then nothing is left on it: a lingering transform would hold a layer
        done = window.setTimeout(() => delete el.dataset.entrance, time + 100);
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(done);
      delete el.dataset.entrance;
    };
  }, [time]);

  return ref;
}
