import { measureCopy } from './contrast';
import { expect, openHydrated, test } from './fixtures';

/**
 * Page copy sits on the 3D scene itself, not on panels, so each station's sky
 * and what floats in it have to leave it readable: 4.5:1, or 3:1 for large
 * text. If this fails after a change to a sky, a station or a camera pose,
 * move the bright thing or raise that station's --veil-copy (World.scss).
 */
const pages = ['Home', 'About', 'Experience', 'Projects', 'Skills', 'Contact'];

for (const theme of ['dark', 'light'] as const) {
  test.describe(`${theme} theme`, () => {
    // Reduced motion cuts the camera between stations and holds the scene still
    test.use({
      theme,
      world: 'on',
      reducedMotion: 'reduce',
      viewport: { width: 1366, height: 768 },
    });

    test('every page reads over its own sky', { tag: '@webgl' }, async ({ page }) => {
      await openHydrated(page, '/');
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      const nav = page.getByRole('navigation', { name: 'Main navigation' });
      for (const name of pages) {
        await nav.getByRole('link', { name, exact: true }).click();
        await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute(
          'aria-current',
          'page'
        );
        // The sky for the station, and the station itself, arrive
        await page.waitForTimeout(4000);
        const faint = (await measureCopy(page)).filter((line) => line.contrast < line.needed);
        expect.soft(faint, `${name} at the top of the page`).toEqual([]);
      }
    });
  });
}
