'use client';

import { useLenis } from 'lenis/react';

import type { MouseEvent } from 'react';

/**
 * Jumps to a category further down the page. Plain anchors without
 * JavaScript; with it the page glides there and the focus goes along.
 */
export function CategoryNav({ items }: { items: { id: string; title: string; count: number }[] }) {
  const lenis = useLenis();

  const jump = (event: MouseEvent, id: string) => {
    const heading = document.getElementById(id);
    if (!heading || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const offset = -Math.max(110, window.innerHeight * 0.16);
    if (lenis) lenis.scrollTo(heading, { offset, immediate: reduce });
    else window.scrollTo({ top: heading.getBoundingClientRect().top + window.scrollY + offset });
    heading.focus({ preventScroll: true });
  };

  return (
    <nav className="skills__jump" aria-label="Skill categories">
      <ul>
        {items.map(({ id, title, count }) => (
          <li key={id}>
            <a href={`#${id}`} className="skills__jump-link" onClick={(e) => jump(e, id)}>
              {title}
              <span className="skills__jump-count">
                <span className="sr-only">, </span>
                {count}
                <span className="sr-only"> skills</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
