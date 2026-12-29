import { expect, openHydrated, routes, test } from './fixtures';

test('the bar marks the page you are on, and the mark crosses to the next', async ({ page }) => {
  await openHydrated(page, '/about');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const about = nav.getByRole('link', { name: 'About' });
  const skills = nav.getByRole('link', { name: 'Skills' });
  await expect(about).toHaveAttribute('aria-current', 'page');

  const course = page.locator('.course');
  const travelled = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const el = document.querySelector('.course')!;
        const observer = new MutationObserver(() => {
          if (!el.hasAttribute('data-travelling')) return;
          observer.disconnect();
          resolve(true);
        });
        observer.observe(el, { attributes: true });
      })
  );
  await skills.click();
  await expect(page).toHaveURL(/\/skills$/);
  await expect(skills).toHaveAttribute('aria-current', 'page');
  await expect(about).not.toHaveAttribute('aria-current');
  // Without a flight to keep step with, it crosses by itself, then locks on
  expect(await travelled).toBe(true);
  await expect(course).toHaveAttribute('data-locked', '');
  await expect(course).not.toHaveAttribute('data-travelling');
});

test('the controls are one group beside the pages', async ({ page }) => {
  await openHydrated(page, '/about');
  const controls = page.getByRole('group', { name: 'Site controls' });
  for (const name of ['Open command palette', '3D effects', 'Sound']) {
    await expect(controls.getByRole('button', { name })).toBeVisible();
  }
  await controls.getByRole('switch', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('every page wears its own station’s colour from the first frame', async ({ page }) => {
  const colours = new Set<string>();
  for (const path of routes) {
    await page.goto(path, { waitUntil: 'commit' });
    await page.waitForSelector('h1');
    colours.add(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--accent-station').trim()
      )
    );
  }
  expect(colours.size).toBe(routes.length);
});

test('free roam never floats over the page’s copy', async ({ page }) => {
  for (const width of [1600, 1366, 1320, 1200, 920, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await openHydrated(page, '/experience');
    await page.evaluate(() => window.scrollTo(0, 900));
    for (const control of await page.locator('.roam, .back-to-top').all()) {
      if (!(await control.isVisible())) continue;
      const box = (await control.boundingBox())!;
      const column = await page
        .locator('#experience')
        .evaluate(
          (el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight)
        );
      expect(box.x, `at ${width}px wide`).toBeGreaterThanOrEqual(column);
    }
  }
});
