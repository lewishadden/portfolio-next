'use client';

import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLenis } from 'lenis/react';

import { startClimb, stopClimb, useClimb } from 'components/World/climb';
import { useBooted } from 'components/World/boot';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useWorldPreference } from '@/hooks/useWorldPreference';

import { longMonth, roleEnds } from './timeline';

import type { ExperienceItem } from '@/types';

/** Puts the page where the replay stopped, so the camera has nowhere to go */
function openAt(role: number, focus: boolean) {
  const target = document.querySelector<HTMLElement>(`#main-content [data-role="${role}"]`);
  if (!target) return null;
  const { top, height } = target.getBoundingClientRect();
  if (focus) target.querySelector<HTMLElement>('.xp__role')?.focus({ preventScroll: true });
  return window.scrollY + top + height / 2 - window.innerHeight * 0.52;
}

/**
 * "Replay the climb": the page steps aside, the camera drops to the foot of
 * the tower and rides it from the first role to the latest, each one's year
 * and title coming up as it passes. Any scroll, key or press ends it, at the
 * role it had reached; left alone it ends at the top. Only offered where the
 * 3D world is running
 */
export function ReplayClimb({ items }: { items: ExperienceItem[] }) {
  const { enabled, supported } = useWorldPreference();
  const still = useReducedMotion();
  const booted = useBooted();
  const lenis = useLenis();
  const { phase, role } = useClimb();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const playing = phase !== 'idle';

  const scrollTo = useCallback(
    (y: number) => {
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo({ top: y, behavior: 'instant' });
    },
    [lenis]
  );

  // The page steps aside (Experience.scss)
  useEffect(() => {
    const root = document.documentElement;
    if (playing) root.dataset.climb = '';
    else delete root.dataset.climb;
    return () => {
      delete root.dataset.climb;
    };
  }, [playing]);

  // Anything the visitor does ends it, and leaves the page at the role it had reached
  useEffect(() => {
    if (!playing) return;
    const stop = () => {
      const at = stopClimb();
      const focused = document.activeElement === buttonRef.current;
      const y = at >= 0 ? openAt(at, focused) : null;
      if (y !== null) scrollTo(Math.max(0, y));
      window.dispatchEvent(new Event('scroll'));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      // Not the button again, nor a scroll from the top of the page
      if (['Enter', ' ', 'Escape'].includes(e.key) || e.key.startsWith('Arrow')) e.preventDefault();
      stop();
    };
    const options = { capture: true, passive: true } as const;
    window.addEventListener('wheel', stop, options);
    window.addEventListener('touchmove', stop, options);
    window.addEventListener('pointerdown', stop, options);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('wheel', stop, options);
      window.removeEventListener('touchmove', stop, options);
      window.removeEventListener('pointerdown', stop, options);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [playing, scrollTo]);

  // Leaving the page takes the camera with it
  useEffect(() => () => void stopClimb(), []);

  if (!enabled || !supported) return null;

  const play = () => {
    // The camera has to be up and drawing, and the page at the top, where the climb ends
    if (!booted || !document.querySelector('.world--ready')) return;
    scrollTo(0);
    startClimb({ still, onEnd: () => window.dispatchEvent(new Event('scroll')) });
  };

  return (
    <>
      <button ref={buttonRef} type="button" className="btn btn--ghost xp__replay" onClick={play}>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
          <path d="M6 1.5 10.5 9H1.5z" fill="currentColor" />
        </svg>
        <span>Replay the climb</span>
      </button>
      <span className="sr-only" role="status">
        {playing ? 'Replaying the climb from the first role. Press any key to stop.' : ''}
      </span>
      {playing &&
        createPortal(<ClimbTitles items={items} role={role} still={still} />, document.body)}
    </>
  );
}

/** Year, title and employer of the role going by. The page has all of it in text: this is for the eye */
function ClimbTitles({
  items,
  role,
  still,
}: {
  items: ExperienceItem[];
  role: number;
  still: boolean;
}) {
  const first = items[items.length - 1];
  return (
    <div className={`climb${still ? ' climb--still' : ''}`} aria-hidden="true">
      <div className="climb__stage">
        <p className={`climb__title climb__title--start${role < 0 ? ' climb__title--on' : ''}`}>
          Back to {longMonth(roleEnds(first.years)[0].text)}
        </p>
        {items.map((item, i) => {
          const [from] = roleEnds(item.years);
          return (
            <p
              key={`${item.company}-${item.years}`}
              className={`climb__title${i === role ? ' climb__title--on' : ''}${
                role >= 0 && i > role ? ' climb__title--past' : ''
              }`}
            >
              <span className="climb__year">{from.year}</span>
              <span className="climb__role">{item.title}</span>
              <span className="climb__company">{item.company}</span>
            </p>
          );
        })}
      </div>
      <ol className="climb__levels">
        {items.map((item, i) => (
          <li
            key={`${item.company}-${item.years}`}
            className={role >= 0 && i >= role ? 'climb__level--done' : undefined}
          />
        ))}
      </ol>
      <p className="climb__hint">Scroll, tap or press any key to stop here</p>
    </div>
  );
}

export default ReplayClimb;
