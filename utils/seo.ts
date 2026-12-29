import content from '../content/content.json';

import type { Metadata } from 'next';

export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://portfolio.lewishadden.com';

export const personName = content.home?.name || 'Portfolio';

/** Search titles run to 60 characters with the name, descriptions from 140 to 160 (seo.spec.ts checks) */
export const siteTitle = 'Freelance React & Next.js Developer UK';
export const siteDescription =
  'Freelance React and Next.js developer in Peterborough, UK. Senior full stack engineer with nine years at IBM, ERGO, ADP and more. Remote, UK and EU.';

// Bump in content.json (global.contentUpdated) whenever site content meaningfully changes;
// feeds sitemap lastModified and ProfilePage dateModified.
export const contentUpdated = content.global?.contentUpdated || '2026-12-29';

/** An absolute URL for a path on the site or a file in public/ */
export const absoluteUrl = (path: string) =>
  path === '/' ? siteUrl : new URL(path, siteUrl).toString();

/** Each route renders its own card via an opengraph-image.tsx next to its page */
const ogImageFor = (path: string, alt: string) => ({
  // Social sites keep a card for as long as its address stays the same
  url: `${path === '/' ? '' : path}/opengraph-image?v=${contentUpdated}`,
  width: 1200,
  height: 630,
  alt,
  type: 'image/jpeg',
});

/**
 * Complete per-page metadata. Next.js replaces (not merges) nested openGraph/twitter
 * objects from the root layout, so every field must be restated here — a page that
 * sets only openGraph.title would silently drop og:type, og:image, siteName, etc.
 */
export function pageMetadata({
  path,
  title,
  description,
}: {
  path: string;
  title: string;
  description: string;
}): Metadata {
  const fullTitle = `${title} | ${personName}`;
  const ogImage = ogImageFor(path, fullTitle);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      url: path,
      siteName: personName,
      title: fullTitle,
      description,
      locale: 'en_GB',
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      creator: '@lewishadden',
      images: [{ url: ogImage.url, alt: fullTitle }],
    },
  };
}

/**
 * For the pages made for a job application (/for): never indexed, and saying
 * nothing of who they are for. Titles, cards and descriptions travel further
 * than the page does: into chat previews, histories and analytics
 */
export function roleMetadata({ title }: { title: string }): Metadata {
  const fullTitle = `${title} | ${personName}`;
  const description = `${personName}, senior full stack engineer: the projects, roles and skills closest to your role, and a short 3D tour of them.`;
  const ogImage = ogImageFor('/for', `${personName}: a page made for your role`);
  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    // No og:url: some apps share that in place of the link they were given, which has the token
    openGraph: {
      type: 'website',
      siteName: personName,
      title: fullTitle,
      description,
      locale: 'en_GB',
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      creator: '@lewishadden',
      images: [{ url: ogImage.url, alt: ogImage.alt }],
    },
  };
}

/* ------------------------------------------------------------------
   Structured data (schema.org), shared by the layout and the pages.
   Everything here comes from content.json: add nothing it doesn't say.
   ------------------------------------------------------------------ */

const contactValue = (name: string) =>
  content.contact.contactInfo.items.find((item) => item.name === name)?.value;

export const personId = `${siteUrl}/#person`;
export const websiteId = `${siteUrl}/#website`;

/** Lewis. On every page from the layout, and whole inside the home page's ProfilePage */
export const personSchema = {
  '@type': 'Person',
  '@id': personId,
  name: personName,
  url: siteUrl,
  image: {
    '@type': 'ImageObject',
    url: absoluteUrl(content.about.image.url),
    width: content.about.image.size.width,
    height: content.about.image.size.height,
  },
  description: siteDescription,
  jobTitle: content.home.titles[0],
  // Freelance: an occupation, not an employer (worksFor would name a company that isn't one)
  hasOccupation: {
    '@type': 'Occupation',
    name: 'Freelance full stack developer',
    occupationLocation: { '@type': 'Country', name: 'United Kingdom' },
    skills: content.skills.marquee.join(', '),
  },
  // Every company in the experience timeline: each of those roles has ended
  alumniOf: [...new Set(content.experience.items.map(({ company }) => company))].map((name) => ({
    '@type': 'Organization',
    name,
  })),
  knowsAbout: [
    'React',
    'Next.js',
    'TypeScript',
    'JavaScript',
    'Node.js',
    'Azure',
    'AWS',
    'Full stack development',
    'Front end development',
    'Back end development',
    'Cloud architecture',
  ],
  email: contactValue('Email'),
  telephone: contactValue('Phone'),
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Peterborough',
    addressRegion: 'Cambridgeshire',
    addressCountry: 'GB',
  },
  sameAs: content.footer.social.map(({ url }) => url),
};

export const websiteSchema = {
  '@type': 'WebSite',
  '@id': websiteId,
  url: siteUrl,
  name: personName,
  alternateName: `${personName}: Portfolio`,
  description: siteDescription,
  publisher: { '@id': personId },
  inLanguage: 'en-GB',
};
