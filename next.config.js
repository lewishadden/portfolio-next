import bundleAnalyzer from '@next/bundle-analyzer';

import { assetVersions } from './config/assetVersions.js';
import { securityHeaders } from './config/securityHeaders.js';

const development = process.env.NODE_ENV !== 'production';
// Models change in place while they are worked on, so development keeps plain addresses
const versions = development ? {} : assetVersions(import.meta.dirname);

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

export default withBundleAnalyzer({
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  env: { ASSET_VERSIONS: JSON.stringify(versions) },
  experimental: {
    optimizePackageImports: ['@iconify/react'],
    inlineCss: true,
  },
  // Public files default to max-age=0; models and renders change rarely, and a
  // cached GLB is what makes link-hover prefetching (World/routes.ts) pay off.
  // An address carrying its file's hash can be kept for good; only the hash of
  // the file as it is now counts, so an old page can't pin a new file to its
  // old address. A later rule wins where two set the same header.
  async headers() {
    const cache = [
      { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
    ];
    const forGood = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];
    return [
      { source: '/:path*', headers: securityHeaders({ development }) },
      // The pages made for a job application: kept out of search here as well as in
      // their HTML (robots.txt would only stop a crawler reading that), and no other
      // site is told the address, which has a company's name in it
      {
        source: '/for/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
      { source: '/static/models/:path*', headers: cache },
      { source: '/static/basis/:path*', headers: cache },
      { source: '/static/skies/:path*', headers: cache },
      // Safari opens a model in Quick Look only when it is served as one
      {
        source: '/static/models/ar/:file.usdz',
        headers: [{ key: 'Content-Type', value: 'model/vnd.usdz+zip' }],
      },
      { source: '/static/earth/:path*', headers: cache },
      { source: '/static/giant/:path*', headers: cache },
      { source: '/static/images/illustrations/:path*', headers: cache },
      ...Object.entries(versions).map(([source, value]) => ({
        source,
        has: [{ type: 'query', key: 'v', value }],
        headers: forGood,
      })),
    ];
  },
  images: {
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000, // 1 year
  },
});
