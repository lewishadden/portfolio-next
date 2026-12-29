import { expect, openHydrated, test } from './fixtures';

import type { Page } from '@playwright/test';

/**
 * Where the page is scrolled to, across navigations: a link opens a page at
 * its top, Back and Forward return to where it was left.
 */

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** Scrolls as a visitor would end up (the page notes where it is as it goes) and lets it rest */
async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  await expect.poll(() => scrollY(page)).toBe(y);
  // The scroll event reaches the page with the next frame
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
}

/** The place holds: not only on arrival, but once everything that moves the page has run */
async function expectScroll(page: Page, y: number) {
  await expect.poll(() => scrollY(page)).toBe(y);
  await page.waitForTimeout(500);
  expect(await scrollY(page)).toBe(y);
}

const nav = (page: Page, name: string) =>
  page.locator('.header').getByRole('link', { name, exact: true });

test('Back and Forward return to where each page was left; a link starts at the top', async ({
  page,
}) => {
  await openHydrated(page, '/experience');
  await scrollTo(page, 1400);

  await nav(page, 'Skills').click();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 0);
  await scrollTo(page, 700);

  await page.goBack();
  await expect(page).toHaveURL(/\/experience$/);
  await expectScroll(page, 1400);

  await page.goForward();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 700);

  // A page visited twice keeps a place for each visit, and a new visit starts at the top
  await nav(page, 'Experience').click();
  await expect(page).toHaveURL(/\/experience$/);
  await expectScroll(page, 0);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/experience$/);
  await expectScroll(page, 1400);
});

test('Back stops a glide still running from the page before', async ({ page }) => {
  await openHydrated(page, '/experience');
  await scrollTo(page, 1400);
  await nav(page, 'Skills').click();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 0);
  // Lenis is still easing towards the wheel's target when Back is pressed
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 900);
  await page.goBack();
  await expect(page).toHaveURL(/\/experience$/);
  await expectScroll(page, 1400);
});

test('the page opens where it was left, without scrolling there', async ({ page }) => {
  await openHydrated(page, '/experience');
  await scrollTo(page, 1400);
  await nav(page, 'Skills').click();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 0);
  // Where the page is on every frame that has its heading in it: the camera
  // flies to the first of these, so it has to be the right one from the start
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const watch = () => {
      if (document.querySelector('#main-content #experience-heading')) seen.push(window.scrollY);
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goBack();
  await expectScroll(page, 1400);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect([...new Set(seen)]).toEqual([1400]);
});

test('a reload keeps the place, and Back still works after it', async ({ page }) => {
  await openHydrated(page, '/experience');
  await scrollTo(page, 1400);
  await nav(page, 'Skills').click();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 0);
  await scrollTo(page, 600);

  await page.reload();
  await page.waitForSelector('body[data-theme]', { state: 'attached' });
  await expectScroll(page, 600);
  await page.goBack();
  await expect(page).toHaveURL(/\/experience$/);
  await expectScroll(page, 1400);
});

test('Back after the skip link opens the page it was used on', async ({ page }) => {
  await openHydrated(page, '/skills');
  await scrollTo(page, 500);
  // Pressed without focusing it, which may bring the top of the page into view by itself
  await page.locator('.skip-link').evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL(/\/skills#main-content$/);
  await expectScroll(page, 0);
  await nav(page, 'About').click();
  await expect(page.locator('#main-content h1')).toHaveText(/About/);

  // The link's entry has no state of the router's, which used to leave the About page showing
  await page.goBack();
  await expect(page).toHaveURL(/\/skills#main-content$/);
  await expect(page.locator('#main-content h1')).toHaveText(/Tech/);
  await page.goBack();
  await expect(page).toHaveURL(/\/skills$/);
  await expectScroll(page, 500);
});

test('the projects ride is picked up at the project it was left at', async ({ page }) => {
  await openHydrated(page, '/projects');
  // Its index glides to a project, where the ride comes to rest
  await page.locator('.projects__index-link').nth(5).click();
  await expect(page.locator('.projects__index-link').nth(5)).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.waitForTimeout(1800);
  const ride = await scrollY(page);
  expect(ride).toBeGreaterThan(1000);

  // The dialog's address is a history entry of its own: the page stays put under it
  await page.getByRole('link', { name: /^View details/ }).click();
  await expect(page).toHaveURL(/\/projects\/.+/);
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await scrollY(page)).toBe(ride);
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectScroll(page, ride);
  await page.goForward();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await scrollY(page)).toBe(ride);
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await nav(page, 'Contact').click();
  await expect(page).toHaveURL(/\/contact$/);
  await expectScroll(page, 0);
  await page.goBack();
  await expect(page).toHaveURL(/\/projects$/);
  await expectScroll(page, ride);
  await expect(page.locator('.projects__index-link').nth(5)).toHaveAttribute(
    'aria-current',
    'true'
  );
});

test.describe('Back to top', () => {
  /** Presses the button and notes where the page is on every frame until it is at the top */
  const pressAndWatch = (page: Page) =>
    page.getByRole('button', { name: /^Back to top/ }).evaluate(async (el: HTMLElement) => {
      const places: number[] = [];
      const began = performance.now();
      el.click();
      while (places.at(-1) !== 0 && performance.now() - began < 8000) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        places.push(window.scrollY);
      }
      return places;
    });
  const onTheWay = (places: number[]) => places.filter((y) => y > 0 && y < 2000);

  test('glides', async ({ page }) => {
    await openHydrated(page, '/experience');
    await scrollTo(page, 2000);
    const places = await pressAndWatch(page);
    expect(places.at(-1)).toBe(0);
    expect(onTheWay(places).length).toBeGreaterThan(2);
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('goes straight there', async ({ page }) => {
      await openHydrated(page, '/experience');
      await scrollTo(page, 2000);
      const places = await pressAndWatch(page);
      expect(places.at(-1)).toBe(0);
      expect(onTheWay(places)).toEqual([]);
    });
  });
});
