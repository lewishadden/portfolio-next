/* ------------------------------------------------------------------
   Security headers for every response (next.config.js).
   ------------------------------------------------------------------ */

/** Lewis's own sites, shown live in frames on the projects pages */
const framedSites = ['drive-king.co.uk', 'smileypets.co.uk', 'sip-happens.co.uk'].flatMap(
  (host) => [`https://${host}`, `https://www.${host}`]
);

const policy = (directives) =>
  Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');

/** Enforced: what no part of the site needs, whatever else loads */
const enforced = policy({
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'form-action': ["'self'"],
  // The site may show itself in a frame; nobody else may
  'frame-ancestors': ["'self'"],
});

/**
 * Everything the site is known to load. Report-only: a violation is logged in
 * the browser's console and nothing is blocked, because what Google Analytics
 * asks for depends on how the property is set up, which can't be tested here.
 *
 * - Scripts need 'unsafe-inline': every page is prerendered, so there is no
 *   request to make a nonce for ThemeScript, Next's own data or gtag's start.
 * - 'wasm-unsafe-eval' and blob: workers are the meshopt decoder, the KTX2
 *   transcoder and the screenshot decoder (components/World).
 * - connect-src blob: is three.js reading textures out of a GLB.
 * - The live layer's socket (app/api/live) is the site's own, which 'self'
 *   covers. Off Vercel it is on a port of its own (utils/live/localServer),
 *   and a policy written by a build that isn't Vercel's allows for that.
 */
const reported = policy({
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'",
    'https://*.googletagmanager.com',
  ],
  'worker-src': ["'self'", 'blob:'],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': [
    "'self'",
    'data:',
    'blob:',
    'https://*.google-analytics.com',
    'https://*.googletagmanager.com',
  ],
  'font-src': ["'self'", 'data:'],
  'media-src': ["'self'", 'data:', 'blob:'],
  'connect-src': [
    "'self'",
    'data:',
    'blob:',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
    // The projects page asks whether a live site answers before it opens it
    ...framedSites,
    ...(process.env.VERCEL ? [] : ['ws:']),
  ],
  'frame-src': ["'self'", ...framedSites],
  'manifest-src': ["'self'"],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'form-action': ["'self'"],
});

/**
 * Tilting a phone moves the camera (accelerometer and gyroscope), and AR
 * needs spatial tracking; the rest is nothing the site asks for. Features
 * left out keep the browser's default.
 */
const permissions = [
  'accelerometer=(self)',
  'gyroscope=(self)',
  'xr-spatial-tracking=(self)',
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'bluetooth=()',
  'midi=()',
].join(', ');

export function securityHeaders({ development }) {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: permissions },
    // frame-ancestors for browsers that don't know it
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'Content-Security-Policy', value: enforced },
    // The dev server evaluates code and talks to the page over a websocket
    ...(development ? [] : [{ key: 'Content-Security-Policy-Report-Only', value: reported }]),
  ];
}
