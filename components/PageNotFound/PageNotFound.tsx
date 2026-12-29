'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';

import { StationReadout } from 'components/StationReadout/StationReadout';
import { StationFallback, illustrations } from 'components/World/StationFallback';

import './PageNotFound.scss';

export type PageNotFoundProps = {
  title: string;
  description: string;
  cta: {
    text: string;
  };
};

const noopSubscribe = () => () => {};

export const PageNotFound = ({ title, description, cta }: PageNotFoundProps) => {
  // The 404 page is prerendered, so the requested path only exists on the client
  const pathname = useSyncExternalStore(
    noopSubscribe,
    () => window.location.pathname,
    () => null
  );

  return (
    <section className="page lost" aria-labelledby="lost-heading">
      <StationFallback src={illustrations.astronaut} />
      <div className="lost__inner">
        <StationReadout />
        <h1 id="lost-heading" className="page-title">
          {title}
        </h1>
        <p className="page-sub">{description}</p>

        <div className="lost__terminal">
          <p>
            <span aria-hidden="true">$ </span>ping {pathname || '/unknown'}
          </p>
          <p className="lost__muted">404. Request timed out: no station at these coordinates.</p>
        </div>

        <div className="lost__actions">
          <Link href="/" className="btn btn--primary">
            {cta.text}
          </Link>
          <Link href="/contact" className="btn btn--ghost">
            Report a broken link
          </Link>
        </div>
      </div>
    </section>
  );
};
