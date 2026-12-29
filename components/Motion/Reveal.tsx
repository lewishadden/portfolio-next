'use client';

import { Children } from 'react';

import { useEntrance } from './useEntrance';

import type { CSSProperties, HTMLAttributes, Ref } from 'react';

import './Reveal.scss';

type RevealTag =
  'div' | 'li' | 'article' | 'aside' | 'section' | 'nav' | 'p' | 'h2' | 'h3' | 'span' | 'ul' | 'dl';

type TagProps = HTMLAttributes<HTMLElement> & { as?: RevealTag };

/**
 * Rises into place the first time it scrolls into view. What is on screen
 * when the page opens doesn't move (see useEntrance)
 */
export function Reveal({
  as = 'div',
  delay = 0,
  y = 20,
  style,
  ...props
}: TagProps & {
  /** Seconds before it starts */
  delay?: number;
  /** How far below its place it starts (px) */
  y?: number;
}) {
  const ref = useEntrance<HTMLElement>(delay);
  const Tag = as as 'div';
  return (
    <Tag
      ref={ref as Ref<HTMLDivElement>}
      data-reveal=""
      style={{ '--reveal-y': `${y}px`, '--reveal-delay': `${delay}s`, ...style } as CSSProperties}
      {...props}
    />
  );
}

/** Its <RevealItem> children rise one after another as the group scrolls into view */
export function RevealGroup({
  as = 'div',
  stagger = 0.08,
  delay = 0,
  style,
  children,
  ...props
}: TagProps & { stagger?: number; delay?: number }) {
  const count = Children.count(children);
  const ref = useEntrance<HTMLElement>(delay, count * stagger);
  const Tag = as as 'div';
  return (
    <Tag
      ref={ref as Ref<HTMLDivElement>}
      data-reveal-group=""
      style={
        {
          '--reveal-delay': `${delay}s`,
          '--reveal-stagger': `${stagger}s`,
          ...style,
        } as CSSProperties
      }
      {...props}
    >
      {children}
    </Tag>
  );
}

export function RevealItem({ as = 'div', y = 20, style, ...props }: TagProps & { y?: number }) {
  const Tag = as as 'div';
  return (
    <Tag
      data-reveal-item=""
      style={{ '--reveal-y': `${y}px`, ...style } as CSSProperties}
      {...props}
    />
  );
}
