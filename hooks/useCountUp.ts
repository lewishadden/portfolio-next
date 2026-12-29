import { useEffect, useRef, useState } from 'react';

/**
 * Counts up to `target` the first time the element scrolls into view. The
 * number is there from the start (in the server's HTML, and for anyone who
 * opens the page with it on screen); it only drops to 0 and counts if it was
 * still below the fold.
 */
export function useCountUp<T extends HTMLElement = HTMLElement>(
  target: number,
  duration = 1600
): [number, React.RefObject<T | null>] {
  const [value, setValue] = useState(target);
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    let frame = 0;
    const count = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - start) / duration));
        setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      count();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target, duration]);

  return [value, ref];
}
