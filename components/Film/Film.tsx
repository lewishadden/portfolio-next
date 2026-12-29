'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '@iconify/react';

import { projectPath } from 'utils/projectPaths';
import { worldStore } from 'components/World/worldStore';

import type { FilmAct } from '@/types';

import './Film.scss';

/**
 * Three projects, a full screen each. With the world running on a wide
 * layout the camera flies to a cinema-sized screen for each act
 * (HomeFilm.tsx) and the page's own scroll scrolls the site on it, so the
 * right-hand side stays clear. Everywhere else the screenshot sits in the
 * page. Each act is as tall as its hold plus the flight on to the next.
 */
export function Film({ acts }: { acts: FilmAct[] }) {
  const rootRef = useRef<HTMLDivElement>(null);

  // How far through each act the page is, for the screens in 3D
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const sections = [...root.querySelectorAll<HTMLElement>('.film__act')];
    worldStore.film = sections.map(() => 0);
    let frame = 0;
    const measure = () => {
      frame = 0;
      sections.forEach((section, i) => {
        const { top, height } = section.getBoundingClientRect();
        const travel = height - window.innerHeight;
        worldStore.film[i] = Math.min(1, Math.max(0, -top / Math.max(travel, 1)));
      });
    };
    const queue = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      worldStore.film = [];
    };
  }, []);

  return (
    <div className="film" ref={rootRef}>
      {acts.map((act, i) => (
        <section
          key={act.slug}
          className="film__act"
          aria-labelledby={`film-${act.slug}`}
          data-world-section={`film-${act.slug}`}
        >
          <div className="film__frame">
            <div className="film__copy">
              <p className="film__kicker">
                <span className="film__count" aria-hidden="true">
                  {i + 1} of {acts.length}
                </span>
                {act.kicker}
              </p>
              <h2 id={`film-${act.slug}`} className="film__title">
                {act.title}
              </h2>
              <p className="film__line">{act.line}</p>
              <ul className="film__facts">
                {act.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
              <p className="film__links">
                <Link href={projectPath(act.slug)} className="btn btn--primary">
                  <span>Read about {act.title}</span>
                </Link>
                {act.url && (
                  <a href={act.url} className="film__visit" target="_blank" rel="noreferrer">
                    Visit the site
                    <Icon icon="ph:arrow-up-right" width={16} height={16} aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </p>
            </div>
            <div className="film__still">
              <Image
                src={act.image.url}
                alt={act.image.alt ?? ''}
                width={act.image.size.width}
                height={act.image.size.height}
                sizes="(max-width: 899px) 92vw, 46vw"
              />
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

export default Film;
