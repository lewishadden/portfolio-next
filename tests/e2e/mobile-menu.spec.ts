import { expect, openHydrated, test } from './fixtures';

test.describe('mobile menu', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('opens under the header, links every page and closes with Escape or a link', async ({
    page,
  }) => {
    await openHydrated(page, '/about');
    const menu = page.locator('#mobile-menu');
    await expect(menu).toBeHidden();

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const close = page.getByRole('button', { name: 'Close navigation menu' });
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link')).toHaveCount(6);
    await expect(menu.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    // The header stays on top, and the site's controls are here, written out
    await expect(close).toBeVisible();
    const controls = menu.getByRole('group', { name: 'Site controls' });
    for (const name of ['Search', 'Free roam', '3D effects', 'Sound']) {
      await expect(controls.getByRole('button', { name })).toBeVisible();
    }
    await controls.getByRole('switch', { name: 'Light mode' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await menu.getByRole('link', { name: 'Skills' }).click();
    await expect(page).toHaveURL(/\/skills$/);
    await expect(menu).toBeHidden();
  });

  test('opens the palette in its place', async ({ page }) => {
    await openHydrated(page, '/about');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.locator('#mobile-menu').getByRole('button', { name: 'Search' }).click();
    await expect(page.locator('#mobile-menu')).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Command' })).toBeFocused();
  });

  test('clears the page away behind it, so the pages read over the scene alone', async ({
    page,
  }) => {
    await openHydrated(page, '/about');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.locator('#main-content')).toHaveCSS('opacity', '0');
    await page.keyboard.press('Escape');
    await expect(page.locator('#main-content')).toHaveCSS('opacity', '1');
  });
});
