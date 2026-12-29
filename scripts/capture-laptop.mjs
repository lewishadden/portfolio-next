/**
 * Photographs the home page's scene for the astronaut's laptop, which the
 * opening shot starts inside (components/World/opening.ts). Run it after
 * anything that changes how the settled home page looks:
 *
 *   npm run build && npx next start -p 3100
 *   node scripts/capture-laptop.mjs [http://localhost:3100]
 *
 * Needs a real GPU. Set PLAYWRIGHT_CHROMIUM_PATH to use a Chromium other
 * than Playwright's own.
 */
import { statSync } from 'fs';

import { chromium } from '@playwright/test';
import sharp from 'sharp';

const base = process.argv[2] ?? 'http://localhost:3100';
const out = new URL('../public/static/skies/', import.meta.url).pathname;

const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});

await Promise.all(
  ['dark', 'light'].map(async (theme) => {
    // The laptop's own shape (lid in components/World/astronaut.ts)
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1036 },
      deviceScaleFactor: 1,
    });
    await context.addInitScript((value) => {
      localStorage.setItem('theme', value);
      // Seen recently: starts settled, without the opening shot itself
      localStorage.setItem('world-loaded-at', String(Date.now()));
    }, theme);
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForSelector('html[data-world-tier]', { timeout: 30_000 });
    await page.waitForTimeout(9_000);
    // Only the world: the page's own copy stays on screen over the shot
    await page.addStyleTag({
      content:
        'body > *:not(.world) { visibility: hidden !important; } .world__veil { display: none; }',
    });
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('body *'))
        if (!element.closest('.world') && !element.querySelector('.world'))
          element.style.setProperty('visibility', 'hidden', 'important');
    });
    await page.waitForTimeout(300);
    const shot = await page.screenshot({ type: 'png' });
    const file = `${out}laptop-${theme}.avif`;
    await sharp(shot).avif({ quality: 62, effort: 5, chromaSubsampling: '4:4:4' }).toFile(file);
    console.log(`${file}: ${(statSync(file).size / 1024).toFixed(0)} KB`);
  })
);
await browser.close();
