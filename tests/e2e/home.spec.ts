import { expect, openHydrated, test } from './fixtures';

test.describe('home page', () => {
  test('says who, what and one thing to do next', async ({ page }) => {
    await openHydrated(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Lewis Hadden' })).toBeVisible();
    const hero = page.locator('.hero');
    await expect(hero.locator('.btn')).toHaveCount(1);
    await hero.getByRole('link', { name: 'See the work' }).click();
    await expect(page).toHaveURL('/projects');
  });

  test('gives three projects a full screen each, with their screenshots when 3D is off', async ({
    page,
  }) => {
    await openHydrated(page, '/');
    const acts = page.locator('.film__act');
    await expect(acts).toHaveCount(3);
    for (const [i, name] of ['Drive King', 'Sidenote', 'ADP RUN'].entries()) {
      const act = acts.nth(i);
      await act.scrollIntoViewIfNeeded();
      await expect(act.getByRole('heading', { level: 2, name })).toBeVisible();
      await expect(act.getByRole('img')).toBeVisible();
    }
    await acts.first().getByRole('link', { name: 'Read about Drive King' }).click();
    await expect(page).toHaveURL('/projects/drive-king');
  });

  test('reads in order on a phone, nothing wider than the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHydrated(page, '/');
    const headings = await page.locator('main h1, main h2').allTextContents();
    expect(headings.slice(0, 4).map((text) => text.trim())).toEqual([
      'Lewis Hadden',
      'Drive King',
      'Sidenote',
      'ADP RUN',
    ]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('offers the astronaut in AR only where a phone can show it', async ({ browser }) => {
    const desktop = await browser.newPage();
    await openHydrated(desktop, '/');
    await expect(desktop.getByRole('button', { name: 'View in your room' })).toHaveCount(0);
    await desktop.close();

    const phone = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36',
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
    });
    await phone.addInitScript(() => localStorage.setItem('world', 'off'));
    const page = await phone.newPage();
    await openHydrated(page, '/');
    await expect(page.getByRole('button', { name: 'View in your room' })).toBeVisible();
    await phone.close();
  });

  test('serves the AR model as one', async ({ request }) => {
    const response = await request.head('/static/models/ar/astronaut.usdz');
    expect(response.headers()['content-type']).toContain('model/vnd.usdz+zip');
  });
});
