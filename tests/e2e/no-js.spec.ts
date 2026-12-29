import { expect, test } from '@playwright/test';

import { routes, test as seeded } from './fixtures';

import type { Locator, Page } from '@playwright/test';

/**
 * Page copy is served at full strength; a few components still render an
 * entrance's starting state (opacity 0) into the server HTML. Nothing may stay
 * hidden because the app isn't running: not without JavaScript, and not when
 * the app never starts (ThemeScript's failsafes).
 */

const pages = [...routes, '/projects/drive-king'];

/** The copy under each page's heading (the hero's tagline on the home page) */
const copy: Record<string, string[]> = {
  '/': ['.hero__tag'],
  '/experience': ['.page-sub', '.xp__role'],
  '/projects/drive-king': ['.project-body__desc'],
};

/** The lowest opacity any of the element's text shows at, counting every ancestor's */
const textOpacity = (locator: Locator) =>
  locator.evaluate((root) => {
    const shownAt = (el: Element) => {
      let opacity = 1;
      for (let at: Element | null = el; at; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    };
    const holders = [root, ...root.querySelectorAll('*')].filter((el) =>
      [...el.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
      )
    );
    return Math.min(...holders.map(shownAt));
  });

/** The page's heading, the copy under it and the footer's call to action are all there to read */
async function expectReadable(page: Page, path: string, timeout = 10_000) {
  const main = page.locator('#main-content');
  const targets = [
    main.locator('h1'),
    ...(copy[path] ?? ['.page-sub']).map((selector) => main.locator(selector).first()),
    page.locator('.footer__cta'),
  ];
  for (const target of targets) {
    await expect(target).toBeVisible();
    await expect.poll(() => textOpacity(target), { timeout }).toBe(1);
  }
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const path of pages) {
    test(`${path} shows its copy`, async ({ page }) => {
      await page.goto(path);
      await expectReadable(page, path);
      // ThemeScript shows the 3D world's progress; without it there is no world to wait for
      await expect(page.locator('.boot')).toBeHidden();
    });
  }
});

/** Every script chunk fails to load (a deploy's old chunks gone, a blocker): the app never starts */
async function breakTheApp(page: Page) {
  await page.route('**/_next/static/chunks/**', (route) =>
    route.request().resourceType() === 'script' ? route.abort() : route.continue()
  );
}

seeded.describe('when the app never starts', () => {
  seeded('the page shows after a few seconds', async ({ page }) => {
    await breakTheApp(page);
    await page.goto('/about');
    const root = page.locator('html');
    await expect(root).not.toHaveAttribute('data-boot');
    await expect(root).toHaveAttribute('data-failsafe', '', { timeout: 8_000 });
    await expectReadable(page, '/about');
    await expect(root).not.toHaveAttribute('data-hydrated');
  });

  seeded.describe('while the 3D world was going to load', () => {
    seeded.use({ world: 'on' });

    seeded('the page is there to read and scroll from the start', async ({ page }) => {
      await breakTheApp(page);
      await page.goto('/');
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-boot', 'loading');
      const heading = page.locator('#main-content h1');
      await expect(heading).toBeVisible();
      expect(await textOpacity(heading)).toBe(1);
      expect(await textOpacity(page.locator('.hero__tag'))).toBe(1);

      // Nothing lies over it
      const covered = await heading.evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(left + width / 4, top + height / 4));
      });
      expect(covered).toBe(false);
      const { width, height } = page.viewportSize()!;
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 600);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    });

    seeded('its progress mark goes in the end', async ({ page }) => {
      seeded.slow();
      await breakTheApp(page);
      await page.goto('/about');
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-boot', 'loading');
      await expect(root).not.toHaveAttribute('data-boot', { timeout: 35_000 });
      await expect(page.locator('.boot')).toBeHidden();
      await expectReadable(page, '/about');
    });
  });
});
