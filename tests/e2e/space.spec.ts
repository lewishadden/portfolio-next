import { expect, openHydrated, routes, test } from './fixtures';

test('sound is off by default, and turning it on is remembered', async ({ page }) => {
  await openHydrated(page, '/');
  const sound = page.getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('sound'))).toBe('on');

  await page.reload();
  await page.waitForSelector('body[data-theme]', { state: 'attached' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('sound'))).toBeNull();
});

test('the skip link stays out of sight until it has focus', async ({ page }) => {
  await openHydrated(page, '/about');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  expect((await skip.boundingBox())!.y + (await skip.boundingBox())!.height).toBeLessThanOrEqual(0);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  expect((await skip.boundingBox())!.y).toBeGreaterThanOrEqual(0);
});

test('every page but home says which station it is docked at', async ({ page }) => {
  // Home's first screen is kept to who, what and one thing to do
  for (const route of routes.filter((path) => path !== '/')) {
    await openHydrated(page, route);
    await expect(page.locator('.station-readout').first()).toContainText(/Docked at the /);
  }
});
