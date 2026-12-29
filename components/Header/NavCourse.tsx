'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import Link from 'next/link';

import { rangeBetween } from 'components/World/range';
import { stationForPath } from 'components/World/routes';
import { emitCue, worldStore } from 'components/World/worldStore';

import { useReducedMotion } from '@/hooks/useReducedMotion';

import type { NavItem } from '@/types';

import './NavCourse.scss';

/** Without a flight (no 3D world), how long the marker takes to cross (s) */
const glide = 0.7;
/** How long it waits for the camera to set off before crossing by itself (s) */
const waitForFlight = 0.3;
/** How long the lock's flash lasts (ms; NavCourse.scss) */
const lockTime = 900;

const ease = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/**
 * The main navigation, on an etched course line. At rest it is six words and
 * a short rule in the page's own colour under the one you are on. The line
 * itself, a finely ticked scale, wakes when you point at the nav or tab into
 * it (with the 3D world on, each page shows how far off it is) and while the
 * camera flies: the rule lets go of the page you left, travels along the
 * scale in step with the camera and locks on under the one you reach.
 *
 * At rest it is all CSS. The marker only exists between two pages.
 */
export function NavCourse({ items, pathname }: { items: NavItem[]; pathname: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const current = items.findIndex(({ href }) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
  );
  const last = useRef(current);

  useLayoutEffect(() => {
    const root = ref.current;
    const from = last.current;
    last.current = current;
    if (!root || reduced || from === current || from < 0 || current < 0) return;
    const labels = root.querySelectorAll<HTMLElement>('.course__label');
    const box = (index: number) => {
      const label = labels[index];
      return { x: label.offsetLeft + label.offsetWidth / 2, width: label.offsetWidth };
    };
    // Hidden on narrow screens: nothing to draw
    if (!root.offsetWidth) return;
    const a = box(from);
    const b = box(current);
    const station = stationForPath(items[current].href);
    root.dataset.travelling = '';
    root.style.setProperty('--from', `${a.x}px`);
    root.style.setProperty('--way', String(Math.sign(b.x - a.x)));

    let frame = 0;
    let began = 0;
    let flown = false;
    let glideFrom = 0;
    const tick = (now: number) => {
      began ||= now;
      const elapsed = (now - began) / 1000;
      const { flight } = worldStore;
      let progress = 0;
      if (flight.active && flight.to === station) {
        flown = true;
        progress = flight.progress;
      } else if (flown) {
        progress = 1;
      } else if (elapsed > waitForFlight) {
        glideFrom ||= elapsed;
        progress = (elapsed - glideFrom) / glide;
      }
      const t = ease(progress);
      const x = a.x + (b.x - a.x) * t;
      // It gathers into a point to travel, and opens out again to lock on
      const open = Math.min(1, Math.abs(2 * t - 1) ** 6);
      const width = 8 + ((t < 0.5 ? a.width : b.width) - 8) * open;
      root.style.setProperty('--at', `${x.toFixed(2)}px`);
      root.style.setProperty('--width', `${width.toFixed(2)}px`);
      worldStore.hudHum = flown ? 0.7 : 0;
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      worldStore.hudHum = 0;
      delete root.dataset.travelling;
      root.dataset.locked = '';
      emitCue('hud-lock');
    };
    root.style.setProperty('--at', `${a.x}px`);
    root.style.setProperty('--width', `${a.width}px`);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      worldStore.hudHum = 0;
      delete root.dataset.travelling;
      delete root.dataset.locked;
    };
  }, [current, items, reduced]);

  // Ticks and clicks, for anyone with sound on
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const linkOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest('.course__link') : null;
    const over = (e: PointerEvent) => {
      const link = linkOf(e.target);
      if (link && link !== linkOf(e.relatedTarget)) emitCue('hud-hover');
    };
    const click = (e: MouseEvent) => {
      if (linkOf(e.target)) emitCue('hud-click');
    };
    root.addEventListener('pointerover', over);
    root.addEventListener('click', click);
    return () => {
      root.removeEventListener('pointerover', over);
      root.removeEventListener('click', click);
    };
  }, []);

  return (
    <div
      className="course"
      ref={ref}
      style={{ '--lock-time': `${lockTime}ms` } as React.CSSProperties}
    >
      <ul className="course__list">
        {items.map(({ href, label }, i) => (
          <li key={href} className="course__item">
            <Link
              href={href}
              className="course__link"
              aria-current={i === current ? 'page' : undefined}
            >
              <span className="course__label">{label}</span>
              {i !== current && (
                <span className="course__range" aria-hidden="true">
                  {rangeBetween(pathname, href)} km
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <span className="course__scale" aria-hidden="true" />
      <span className="course__wake" aria-hidden="true" />
      <span className="course__marker" aria-hidden="true" />
    </div>
  );
}
