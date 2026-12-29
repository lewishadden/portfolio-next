import { gaInit } from '../../components/GoogleAnalyticsDeferred/gaInit';
import { assetVersions } from '../../config/assetVersions.js';

import { expect, openHydrated, test } from './fixtures';

test('the geolocation endpoint gives a rough place, never an address or coordinates', async ({
  request,
}) => {
  // What Vercel's edge adds to a request (the city arrives percent-encoded)
  const response = await request.get('/api/geo', {
    headers: {
      'x-real-ip': '203.0.113.7',
      'x-forwarded-for': '203.0.113.7',
      'x-vercel-ip-country': 'GB',
      'x-vercel-ip-country-region': 'ENG',
      'x-vercel-ip-city': 'Bishop%27s%20Stortford',
      'x-vercel-ip-latitude': '51.8721',
      'x-vercel-ip-longitude': '0.1592',
      'x-vercel-ip-postal-code': 'CM23',
    },
  });
  expect(response.ok()).toBe(true);
  const body = await response.json();
  expect(body.geo).toMatchObject({ country: 'GB', city: "Bishop's Stortford" });
  const text = JSON.stringify(body);
  for (const precise of ['203.0.113.7', '51.8721', '0.1592', 'CM23']) {
    expect(text).not.toContain(precise);
  }
});

test('analytics hears the country, region and city, and no more', async ({ page }) => {
  await page.goto('/llms.txt');
  // A place name with an apostrophe used to end the script's string early,
  // and analytics never started for those visitors
  await page.addScriptTag({
    content: gaInit('G-TEST', { country: 'GB', region: 'lhr1', city: "Bishop's Stortford" }),
  });
  const calls = await page.evaluate(() =>
    (window as unknown as { dataLayer: IArguments[] }).dataLayer.map((call) => Array.from(call))
  );
  // Set first: `config` sends the page view, and `set` only reaches what follows it
  expect(calls.map((call) => call[0])).toEqual(['js', 'set', 'config']);
  expect(calls[1]).toEqual([
    'set',
    'user_properties',
    { country: 'GB', region: 'lhr1', city: "Bishop's Stortford", flag: '' },
  ]);
  expect(calls[2]).toEqual(['config', 'G-TEST']);
});

test('a page built last year starts cleanly in the new year', async ({ page }) => {
  // The footer's year is prerendered: a visit after New Year, before the next
  // deploy, used to hydrate a different year over it on every page
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const nextYear = new Date().getFullYear() + 1;
  await page.clock.setFixedTime(new Date(nextYear, 0, 2));
  await openHydrated(page, '/about');
  await expect(page.locator('.footer__copy')).toContainText(`\u00a9 ${nextYear}`);
  expect(errors).toEqual([]);
});

test('every response carries the security headers', async ({ request }) => {
  for (const path of [
    '/',
    '/projects/drive-king',
    '/api/geo',
    '/static/models/heroes/sd/satellite.glb',
  ]) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    // Tilting a phone moves the camera
    expect(headers['permissions-policy'], path).toContain('gyroscope=(self)');
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'self'");
    expect(headers['content-security-policy-report-only'], path).toContain("default-src 'self'");
  }
});

test('a 3D asset is kept for good only under the address of what it holds now', async ({
  request,
}) => {
  const versions = assetVersions(process.cwd());
  for (const path of [
    '/static/models/heroes/sd/satellite.glb',
    '/static/basis/basis_transcoder.wasm',
  ]) {
    const cacheControl = async (query: string) =>
      (await request.head(path + query)).headers()['cache-control'];
    expect(await cacheControl(`?v=${versions[path]}`)).toContain('immutable');
    // Another version's address (a page from before a deploy) mustn't pin this one's content
    expect(await cacheControl('?v=0123456789')).not.toContain('immutable');
    expect(await cacheControl('')).toContain('max-age=86400');
  }
});
