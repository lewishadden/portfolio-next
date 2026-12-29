import { Fragment } from 'react';

import './Marquee.scss';

/**
 * A slow, quiet line of words. The track is duplicated once (aria-hidden) for
 * a seamless loop; hover pauses it.
 */
export const Marquee = ({
  items,
  duration = 60,
  className = '',
  reverse = false,
  label,
}: {
  items: string[];
  /** No longer shown: a hairline divides them */
  separator?: string;
  /** Seconds for one full loop. */
  duration?: number;
  className?: string;
  reverse?: boolean;
  /** Accessible summary; the moving text itself is hidden from screen readers */
  label?: string;
}) => {
  const row = (hidden: boolean) => (
    <div className="marquee__row" aria-hidden={hidden || undefined}>
      {items.map((item, i) => (
        <Fragment key={`${item}-${i}`}>
          <span className="marquee__item">{item}</span>
          <span className="marquee__sep" aria-hidden="true" />
        </Fragment>
      ))}
    </div>
  );

  return (
    <div
      className={`marquee ${reverse ? 'marquee--reverse' : ''} ${className}`}
      role={label ? 'marquee' : undefined}
      aria-label={label}
    >
      <div
        className="marquee__track"
        style={{ '--marquee-duration': `${duration}s` } as React.CSSProperties}
      >
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
};

export default Marquee;
