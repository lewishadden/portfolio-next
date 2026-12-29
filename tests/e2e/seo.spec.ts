import { readFileSync } from 'node:fs';

import { expect, openHydrated, routes, test } from './fixtures';

import type { APIRequestContext } from '@playwright/test';
import type { ResumeData } from '../../types';

const content: ResumeData = JSON.parse(readFileSync('content/content.json', 'utf8'));
const projects = content.projects.items;
const pages = [...routes, ...projects.map(({ slug }) => `/projects/${slug}`)];

async function text(request: APIRequestContext, path: string) {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  return response.text();
}

const entities: Record<string, string> = { amp: '&', quot: '"', '#x27': "'", lt: '<', gt: '>' };
const decode = (html = '') => html.replace(/&([\w#]+);/g, (all, name) => entities[name] ?? all);

type Node = Record<string, unknown>;

/** Every schema.org node a page's structured data describes */
const structuredData = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].flatMap(
    ([, json]) => JSON.parse(json)['@graph'] as Node[]
  );

test('the sitemap lists every section and project page', async ({ request }) => {
  const xml = await text(request, '/sitemap.xml');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const path of routes) expect(urls).toContain(path);
  expect(urls).toContain('/projects/drive-king');
  expect(urls.filter((p) => p.startsWith('/projects/')).length).toBeGreaterThan(10);
});

test('the sitemap lists every project screenshot, each at an address that works', async ({
  request,
}) => {
  const xml = await text(request, '/sitemap.xml');
  const images = [...xml.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => new URL(m[1]));
  const paths = images.map(({ pathname }) => decodeURIComponent(pathname));
  for (const { url } of projects.flatMap((project) => project.images)) {
    expect(paths).toContain(url);
  }
  const statuses = await Promise.all(
    images.map(async ({ pathname }) => (await request.head(pathname)).status())
  );
  expect(new Set(statuses)).toEqual(new Set([200]));
});

test('every page has a search title and description of its own, neither cut short', async ({
  request,
}) => {
  const seen = new Set<string>();
  for (const path of pages) {
    const html = await text(request, path);
    const title = decode(html.match(/<title>([^<]*)/)?.[1]);
    const description = decode(html.match(/<meta name="description" content="([^"]*)/)?.[1]);
    expect.soft(title.length, `${path}: "${title}"`).toBeGreaterThanOrEqual(50);
    expect.soft(title.length, `${path}: "${title}"`).toBeLessThanOrEqual(60);
    expect.soft(description.length, `${path}: "${description}"`).toBeGreaterThanOrEqual(140);
    expect.soft(description.length, `${path}: "${description}"`).toBeLessThanOrEqual(160);
    expect.soft(seen.has(title) || seen.has(description), `${path} repeats another`).toBe(false);
    seen.add(title).add(description);
  }
});

test('a missing page is not indexed, nor passed off as the home page', async ({ request }) => {
  const html = await (await request.get('/no-such-page')).text();
  expect(html).toContain('<title>Page Not Found | Lewis Hadden</title>');
  expect(html).not.toContain('rel="canonical"');
  expect(html).not.toContain('content="index, follow"');
});

test('structured data describes Lewis, the site and each project', async ({ request }) => {
  for (const path of pages) {
    const nodes = structuredData(await text(request, path));
    const ids = nodes.map((node) => node['@id']);
    const find = (type: string) => nodes.find((node) => node['@type'] === type);
    expect(find('Person'), path).toMatchObject({ name: 'Lewis Hadden' });
    expect(find('WebSite'), path).toBeTruthy();

    // A reference has to lead to something described on the page
    for (const [, id] of JSON.stringify(nodes).matchAll(/\{"@id":"([^"]+)"\}/g)) {
      expect(ids, path).toContain(id);
    }
    if (path === '/') {
      expect(find('ProfilePage')).toMatchObject({
        mainEntity: { '@type': 'Person', name: 'Lewis Hadden' },
      });
    } else {
      expect(find('BreadcrumbList'), path).toBeTruthy();
    }
    if (path === '/projects') {
      expect(find('ItemList')).toMatchObject({ numberOfItems: projects.length });
    }
    if (path.startsWith('/projects/')) {
      const project = projects.find(({ slug }) => path.endsWith(`/${slug}`));
      expect(find('CreativeWork'), path).toMatchObject({ name: project?.title });
    }
  }
});

test('counts in the copy come from the content', async ({ page, request }) => {
  for (const path of pages) expect(await text(request, path)).not.toMatch(/\{\w+Count\}/);
  await page.goto('/');
  await expect(page.getByText(`${projects.length} shown here`)).toBeAttached();
  await expect(page.getByText(`from ${content.skills.icons.length} technologies`)).toBeAttached();
});

test('llms.txt has every project', async ({ request }) => {
  const llms = await text(request, '/llms.txt');
  for (const { title, startDate, slug } of projects) {
    expect(llms).toContain(`### ${title} (${startDate})`);
    expect(llms).toContain(`/projects/${slug}\n`);
  }
});

test('the web manifest names the site and its icons load', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = JSON.parse(await text(request, href!));
  expect(manifest.short_name).toBe('Lewis Hadden');
  for (const { src } of manifest.icons) {
    const response = await request.get(src);
    expect(response.headers()['content-type']).toBe('image/png');
  }
});

test('the browser bars take the colour of the theme in use', async ({ page }) => {
  // The first theme-color that applies wins. The saved theme here is dark, whatever the OS says
  await page.emulateMedia({ colorScheme: 'light' });
  await openHydrated(page, '/about');
  const barColour = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(
          ({ media }) => !media || matchMedia(media).matches
        )?.content
    );
  const pageColour = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim()
    );
  expect(await barColour()).toBe(await pageColour());
  const dark = await barColour();

  await page.getByRole('switch', { name: 'Switch to light mode' }).click();
  await expect.poll(barColour).not.toBe(dark);
  expect(await barColour()).toBe(await pageColour());
});

for (const path of [...routes, '/projects/drive-king', '/projects/airdoctor-webhook']) {
  test(`${path} has its own Open Graph image`, async ({ page, request }) => {
    await page.goto(path);
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toBeTruthy();
    const imagePath = new URL(ogImage!).pathname;
    expect(imagePath).toBe(`${path === '/' ? '' : path}/opengraph-image`);

    const response = await request.get(imagePath);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/jpeg');
  });
}

test('icons come from the offline bundle, never the Iconify API', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('iconify.design')) external.push(req.url());
  });
  const missing: string[] = [];
  page.on('console', (msg) => {
    if (msg.text().includes('Not in the offline bundle')) missing.push(msg.text());
  });
  for (const path of [...routes, '/projects/drive-king']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(external).toEqual([]);
  expect(missing).toEqual([]);
});
