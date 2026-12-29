import { useCallback } from 'react';
import { useLenis } from 'lenis/react';

import { useReducedMotion } from './useReducedMotion';

/** Back to the top of the page: a glide for those who welcome motion, a jump for those who don't */
export function useScrollToTop() {
  const reduceMotion = useReducedMotion();
  const lenis = useLenis();
  return useCallback(() => {
    if (lenis) lenis.scrollTo(0, { immediate: reduceMotion });
    else window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
  }, [lenis, reduceMotion]);
}
