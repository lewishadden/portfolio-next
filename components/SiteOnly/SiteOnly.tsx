'use client';

import { usePathname } from 'next/navigation';

import { barePath } from './barePath';

import type { ReactNode } from 'react';

/** The site round a page (the 3D world, header, footer and the rest): everywhere but the flight stick */
export function SiteOnly({ children }: { children: ReactNode }) {
  return usePathname() === barePath ? null : children;
}
