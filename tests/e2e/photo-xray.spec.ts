import { decodeView, encodeView } from 'components/World/photo';

import { expect, openHydrated, test } from './fixtures';

/** Photo mode in free roam, links back to a view, and the X-ray */

const view = { x: -9, y: 4.5, z: 13, yaw: -0.55, pitch: -0.18, roll: 0.1, fov: 42 };

test.describe('a link to a view', () => {
  test('says the same thing coming out as going in', () => {
    const back = decodeView(encodeView(view))!;
    for (const key of Object.keys(view) as (keyof typeof view)[])
      expect(back[key], key).toBeCloseTo(view[key], 1);
  });

  test('is refused when it is not one', () => {
    for (const nonsense of ['', 'A', 'hello world', '%%%', encodeView(view).slice(0, -4)])
      expect(decodeView(nonsense), nonsense).toBeNull();
  });

  test('opens the page as usual with 3D off, and tidies the address', async ({ page }) => {
    await openHydrated(page, `/?view=${encodeView(view)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Lewis Hadden' })).toBeVisible();
    await expect(page).toHaveURL('/');
    await expect(page.locator('#main-content')).not.toHaveAttribute('inert');
  });
});

test.describe('with the world on', () => {
  test.use({ world: 'on', reducedMotion: 'reduce' });

  test(
    'the X-ray opens from the keyboard, says what it shows, and closes',
    {
      tag: '@webgl',
    },
    async ({ page }) => {
      await openHydrated(page, '/about');
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      const notes = page.getByRole('complementary', { name: 'How this scene is made' });

      // One letter by itself does nothing on a page
      await page.keyboard.press('x');
      await expect(notes).toBeHidden();
      await page.keyboard.press('Alt+Shift+KeyX');
      await expect(notes).toBeVisible();
      await expect(notes).toContainText('Tether');
      await expect(notes).toContainText(/[\d,]+ triangles, [\d,]+ draw calls/, { timeout: 30_000 });
      await page.keyboard.press('Escape');
      await expect(notes).toBeHidden();
    }
  );

  test(
    'a shared view opens in free roam, and the camera takes a postcard of it',
    {
      tag: '@webgl',
    },
    async ({ page }) => {
      await page.goto(`/?view=${encodeView(view)}`);
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      await expect(page.locator('html')).toHaveAttribute('data-world-mode', 'explore');
      await page.keyboard.press('p');
      const camera = page.getByRole('region', { name: 'Photo mode' });
      await expect(camera).toBeVisible();
      await camera.getByRole('radio', { name: 'Mono' }).check();
      const saved = page.waitForEvent('download', { timeout: 60_000 });
      await camera.getByRole('button', { name: 'Take the photo' }).click();
      expect((await saved).suggestedFilename()).toMatch(/^[a-z-]+\.jpg$/);
      // Escape puts the camera away, not free roam
      await page.keyboard.press('Escape');
      await expect(camera).toBeHidden();
      await expect(page.locator('html')).toHaveAttribute('data-world-mode', 'explore');
    }
  );
});
