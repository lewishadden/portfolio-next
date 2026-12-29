import content from '../content/content.json';
import { personName, siteDescription } from 'utils/seo';
import { themeColors } from 'utils/themeColors';

import type { MetadataRoute } from 'next';

/** What "Add to Home Screen" and "Install" use. Icons: scripts/generate-brand-icons.mjs */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${personName}: ${content.home.titles[0]}`,
    short_name: personName,
    description: siteDescription,
    lang: 'en-GB',
    start_url: '/',
    scope: '/',
    // Keeps the browser's back button: project links lead off the site
    display: 'minimal-ui',
    background_color: themeColors.dark,
    theme_color: themeColors.dark,
    categories: ['portfolio', 'business'],
    icons: [
      { src: '/static/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/static/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/static/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: content.global.navItems
      .filter(({ href }) => ['/projects', '/contact'].includes(href))
      .map(({ href, label }) => ({ name: label, url: href })),
  };
}
