import { PageNotFound } from 'components/PageNotFound/PageNotFound';

import type { Metadata } from 'next';

// Without its own, a missing page would claim the home page's title and canonical address
export const metadata: Metadata = {
  title: 'Page Not Found',
  description: 'This page doesn’t exist, or it has moved.',
  alternates: { canonical: null },
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <PageNotFound
      title="Lost in space"
      description="This page drifted out of orbit. The link may be broken, or the page has moved. Let’s get you back to base."
      cta={{
        text: 'Back to base',
      }}
    />
  );
}
