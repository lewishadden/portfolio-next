'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';

import { isRolePath } from 'utils/rolePaths';

import { gaInit } from './gaInit';

import type { VisitorGeo } from './gaInit';

/**
 * Defers Google Analytics loading until the browser is idle,
 * keeping gtag out of Lighthouse's critical rendering path.
 * Geo data (country, region, city: nothing finer) comes from /api/geo so the
 * rest of the site can stay static.
 */
export const GoogleAnalyticsDeferred = ({ gaId }: { gaId: string }) => {
  const [geo, setGeo] = useState<VisitorGeo | null>(null);

  useEffect(() => {
    // A visit that begins on a page made for one company isn't counted: its address,
    // which analytics would record, says who the visitor is
    if (!gaId || isRolePath(window.location.pathname)) return;
    // Nor is a browser driven by a script: tests and screenshots of this very site, mostly
    if (navigator.webdriver) return;

    let cancelled = false;
    const load = async () => {
      let data: VisitorGeo = {};
      try {
        const res = await fetch('/api/geo');
        if (res.ok) data = ((await res.json()) as { geo?: VisitorGeo }).geo ?? {};
      } catch {
        // GA still loads without geo user properties
      }
      if (!cancelled) setGeo(data);
    };

    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(load, { timeout: 4000 });
      return () => {
        cancelled = true;
        cancelIdleCallback(id);
      };
    }

    const timer = setTimeout(load, 3500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [gaId]);

  if (!gaId || !geo) return null;

  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="lazyOnload" />
      <Script id="ga-init" strategy="lazyOnload">
        {gaInit(gaId, geo)}
      </Script>
    </>
  );
};
