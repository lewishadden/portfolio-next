import { expect, openHydrated, test } from './fixtures';

import type { Page } from '@playwright/test';

/** The 3D world when something goes wrong: slow, failing, or its WebGL context taken away */

const notice = (page: Page) => page.locator('.launch-notice');
const tourButton = (page: Page) => page.getByRole('button', { name: 'Take the tour' });
const chunks = '**/_next/static/chunks/**';

test.describe('asking for the tour when the world is not running', () => {
  test('says it is on its way, then that it is slow, and can be called off', async ({ page }) => {
    await openHydrated(page, '/');
    // The page is up; the world's own code never arrives
    await page.route(chunks, () => new Promise(() => {}));
    await tourButton(page).click();
    const status = notice(page).getByRole('status');
    await expect(status).toContainText('Starting the 3D world');
    await expect(status).toContainText('The tour begins as soon as it is ready');
    // It used to give up here without a word
    await expect(status).toContainText('still loading', { timeout: 15_000 });

    await notice(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(status).toBeEmpty();
    await expect(notice(page).getByRole('button')).toHaveCount(0);
    await expect(tourButton(page)).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-world-mode', 'page');
  });

  test('a failed download says so and can be tried again', async ({ page }) => {
    await openHydrated(page, '/');
    await page.route(chunks, (route) => route.abort());
    await tourButton(page).click();
    await expect(notice(page).getByRole('status')).toContainText('could not start');
    await expect(notice(page).getByRole('status')).toContainText('the tour cannot begin');
    // The page falls back to its 2D self, and 3D can still be switched on
    await expect(page.locator('html')).toHaveAttribute('data-world', 'off');
    await expect(page.getByRole('button', { name: '3D effects' })).toBeEnabled();
    // It broke down; the visitor didn't choose to do without it
    expect(await page.evaluate(() => localStorage.getItem('world'))).toBeNull();

    await page.unroute(chunks);
    await notice(page).getByRole('button', { name: 'Try again' }).click();
    await expect(notice(page).getByRole('status')).toContainText('Starting the 3D world');
    await expect(notice(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(page.locator('.world canvas')).toHaveCount(1, { timeout: 20_000 });
  });

  test('without WebGL it says so, and keyboard focus is not lost', async ({ page }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          if (type.includes('webgl')) return null;
          return (getContext as (...args: unknown[]) => unknown).call(this, type, ...rest);
        },
      });
    });
    await openHydrated(page, '/');
    await tourButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(notice(page).getByRole('status')).toContainText('could not start', {
      timeout: 20_000,
    });
    // The buttons that offered 3D have gone, one of them with the focus on it
    await expect(tourButton(page)).toHaveCount(0);
    await expect(notice(page).getByRole('button', { name: 'Try again' })).toBeFocused();
    await notice(page).getByRole('button', { name: 'Close' }).click();
    await expect(notice(page).getByRole('button')).toHaveCount(0);
  });
});

test.describe('when the browser takes the WebGL context away', { tag: '@webgl' }, () => {
  test.use({ world: 'on', reducedMotion: 'reduce' });

  /** Loses the context of the canvas on the page, and hands it back if asked to */
  async function loseContext(page: Page, giveBack: boolean) {
    // three.js signs its canvas once it has a context; the scene mounts just after
    await expect(page.locator('.world canvas[data-engine]')).toHaveCount(1, { timeout: 60_000 });
    await page.waitForTimeout(1_000);
    await page.locator('.world canvas').evaluate((canvas: HTMLCanvasElement, back) => {
      canvas.dataset.old = '';
      const lose = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
      lose.loseContext();
      if (back) window.setTimeout(() => lose.restoreContext(), 300);
    }, giveBack);
  }

  test('the world hides, then comes back on a new canvas', async ({ page }) => {
    // The world's workers, WebAssembly and textures all fit the policy that is only reported so far
    await page.addInitScript(() => {
      const blocked: string[] = [];
      Object.assign(window, { blocked });
      document.addEventListener('securitypolicyviolation', (event) =>
        blocked.push(`${event.effectiveDirective} ${event.blockedURI}`)
      );
    });
    await openHydrated(page, '/about');
    await page.waitForSelector('.world--ready', { state: 'attached', timeout: 90_000 });
    await loseContext(page, true);
    await expect(page.locator('.world--ready')).toHaveCount(0);
    // Warmed up from scratch, the sky baked again with it
    await page.waitForSelector('.world--ready', { state: 'attached', timeout: 90_000 });
    await expect(page.locator('.world canvas')).toHaveCount(1);
    await expect(page.locator('.world canvas[data-old]')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-world', 'on');
    expect(await page.evaluate(() => (window as unknown as { blocked: string[] }).blocked)).toEqual(
      []
    );
  });

  test('it stays off if that keeps happening, and can be switched back on', async ({ page }) => {
    await openHydrated(page, '/about');
    // Never handed back: a new canvas all the same
    await loseContext(page, false);
    await expect(page.locator('.world canvas[data-old]')).toHaveCount(0, { timeout: 20_000 });
    await loseContext(page, true);
    await expect(page.locator('.world canvas[data-old]')).toHaveCount(0, { timeout: 20_000 });

    // A third time: the 2D page, with nothing recorded as the visitor's choice
    await loseContext(page, true);
    await expect(page.locator('html')).toHaveAttribute('data-world', 'off');
    await expect(page.locator('.world canvas')).toHaveCount(0);
    await expect(page.locator('.station-fallback')).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => localStorage.getItem('world'))).toBeNull();
    const toggle = page.getByRole('button', { name: '3D effects' });
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-world', 'on');
    await expect(page.locator('.world canvas')).toHaveCount(1, { timeout: 20_000 });
  });
});
