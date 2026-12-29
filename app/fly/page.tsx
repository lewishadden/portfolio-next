import { Fly } from 'components/Fly/Fly';
import { siteUrl } from 'utils/seo';

import type { Metadata, Viewport } from 'next';

/** Only of use with a computer in free roam in front of you, so not a page to find in a search */
export const metadata: Metadata = {
  title: 'Flight Stick',
  description: 'Use your phone to fly the 3D world on your computer.',
  alternates: { canonical: null },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Out to the edges, round a notch: Fly.scss keeps the controls clear of it
  viewportFit: 'cover',
  themeColor: '#05060d',
};

export default function FlyPage() {
  return <Fly site={new URL(siteUrl).host} />;
}
