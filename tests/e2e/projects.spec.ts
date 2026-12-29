import { expect, openHydrated, test } from './fixtures';

import type { Page } from '@playwright/test';

/** Brings a project to the front (the index link), where its "View details" lives */
async function pick(page: Page, name: string) {
  const index = page.getByRole('navigation', { name: 'Projects' });
  await index.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

test.describe('project modal', () => {
  test('opens at the project URL and closes back to the list', async ({ page }) => {
    await openHydrated(page, '/projects');
    await pick(page, 'Drive King');
    const card = page.getByRole('link', { name: 'View details for Drive King' });
    await expect(card).toHaveAttribute('href', '/projects/drive-king');

    await card.click();
    await expect(page).toHaveURL(/\/projects\/drive-king$/);
    const dialog = page.getByRole('dialog', { name: 'Drive King' });
    await expect(dialog).toBeVisible();
    // The project steps stay mounted underneath: no navigation happened
    await expect(page.getByRole('heading', { level: 1, name: 'Selected projects' })).toBeAttached();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(card).toBeFocused();
  });

  test('the Back button closes it and Forward reopens it', async ({ page }) => {
    await openHydrated(page, '/projects');
    await pick(page, 'Sidenote');
    await page.getByRole('link', { name: 'View details for Sidenote' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sidenote' });
    await expect(dialog).toBeVisible();

    await page.goBack();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/projects$/);

    await page.goForward();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/sidenote$/);
  });

  test('keeps the scroll position', async ({ page }) => {
    await openHydrated(page, '/projects');
    await pick(page, 'Audex');
    const card = page.getByRole('link', { name: 'View details for Audex' });
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));

    // Where the visitor left the list: scroll the card into view and let the
    // smooth scrolling (CSS + Lenis) settle before clicking
    await card.scrollIntoViewIfNeeded();
    let settled = -1;
    await expect
      .poll(async () => {
        const start = await scrollY();
        await page.waitForTimeout(250);
        settled = await scrollY();
        return settled === start;
      })
      .toBe(true);
    expect(settled).toBeGreaterThan(0);

    await card.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close project details' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    // The dialog pins the page while open, snapping back anything that scrolls it
    await expect.poll(scrollY).toBe(settled);
  });
});

test.describe('project index', () => {
  test('picks the project in front, and every project keeps its own link', async ({ page }) => {
    await openHydrated(page, '/projects');
    const index = page.getByRole('navigation', { name: 'Projects' });
    const links = index.getByRole('link');
    await expect(links.first()).toHaveAttribute('aria-current', 'true');
    await expect(links.first()).toHaveAttribute('href', /^\/projects\/[\w-]+$/);

    const sidenote = index.getByRole('link', { name: 'Sidenote', exact: true });
    await sidenote.click();
    await expect(sidenote).toHaveAttribute('aria-current', 'true');
    await expect(links.first()).not.toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('heading', { level: 2, name: 'Sidenote' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'View details for Sidenote' })).toBeVisible();

    // One crawlable link per project
    const count = await links.count();
    expect(count).toBeGreaterThan(5);
    const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(count);
  });
});

test.describe('live sites', () => {
  const site = 'https://drive-king.co.uk';
  const stub =
    '<!doctype html><title>Stub</title><body style="height:3000px"><button>Book a lesson</button>';

  // Never the real sites: a stand-in answers for them, or nothing does
  const answer = (page: Page) =>
    page.route(`${site}/**`, (route) => route.fulfill({ contentType: 'text/html', body: stub }));
  const useIt = (page: Page) => page.getByRole('button', { name: 'Use the live site: Drive King' });
  const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Drive King: live site' });

  test('is only fetched once asked for, and works where the screenshot was', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(site)) asked.push(request.url());
    });
    await answer(page);
    await openHydrated(page, '/projects');
    await pick(page, 'Drive King');
    await expect(useIt(page)).toBeVisible();
    expect(asked).toEqual([]);

    await useIt(page).click();
    const dialog = dialogOf(page);
    await expect(dialog).toHaveAttribute('data-state', 'ready');
    const frame = dialog.locator('iframe');
    await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);
    await expect(frame).not.toHaveAttribute('sandbox', /top-navigation/);
    await frame.contentFrame().getByRole('button', { name: 'Book a lesson' }).click();
    await expect(dialog.getByRole('link', { name: /new tab/ })).toHaveAttribute('href', site);
  });

  test('keeps focus, holds the page still, and Escape gives both back', async ({ page }) => {
    await answer(page);
    await openHydrated(page, '/projects');
    await pick(page, 'Drive King');
    // The ride settles on the project before anything is measured
    await expect
      .poll(async () => {
        const before = await page.evaluate(() => window.scrollY);
        await page.waitForTimeout(250);
        return (await page.evaluate(() => window.scrollY)) - before;
      })
      .toBe(0);
    const scrolled = await page.evaluate(() => Math.round(window.scrollY));
    await useIt(page).click();
    const dialog = dialogOf(page);
    await expect(dialog).toHaveAttribute('data-state', 'ready');
    const close = dialog.getByRole('button', { name: 'Close the live site' });
    await expect(close).toBeFocused();
    await expect(page.locator('#main-content')).toHaveAttribute('inert', '');

    // Back past the first control comes round to the site, not out to the page
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('link', { name: /new tab/ })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.locator('iframe')).toBeFocused();

    await page.mouse.wheel(0, 900);
    await close.focus();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(useIt(page)).toBeFocused();
    await expect(page.locator('#main-content')).not.toHaveAttribute('inert', '');
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrolled))
      .toBeLessThan(3);
  });

  test('says when the site cannot be reached, and tries again', async ({ page }) => {
    await page.route(`${site}/**`, (route) => route.abort());
    await openHydrated(page, '/projects/drive-king');
    await useIt(page).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByText('drive-king.co.uk could not load here.')).toBeVisible();

    await page.unroute(`${site}/**`);
    await answer(page);
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await expect(dialog).toHaveAttribute('data-state', 'ready');
  });

  test("closes back to the project's dialog when opened from it", async ({ page }) => {
    await answer(page);
    await openHydrated(page, '/projects');
    await pick(page, 'Drive King');
    await page.getByRole('link', { name: 'View details for Drive King' }).click();
    const project = page.getByRole('dialog', { name: 'Drive King', exact: true });
    await project.getByRole('button', { name: 'Use the live site: Drive King' }).click();
    await expect(dialogOf(page)).toHaveAttribute('data-state', 'ready');
    await page.keyboard.press('Escape');
    await expect(dialogOf(page)).toHaveCount(0);
    await expect(project).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/drive-king$/);
  });

  test('fills a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await answer(page);
    await openHydrated(page, '/projects/drive-king');
    await useIt(page).click();
    await expect(dialogOf(page)).toHaveAttribute('data-state', 'ready');
    const box = await dialogOf(page).locator('iframe').boundingBox();
    expect(box?.width).toBeGreaterThan(370);
    expect(box?.height).toBeGreaterThan(740);
  });

  test('are offered only for sites that allow it', async ({ page }) => {
    await openHydrated(page, '/projects');
    await pick(page, 'Sidenote');
    await expect(page.getByRole('button', { name: /Use the live site/ })).toHaveCount(0);
  });
});

test.describe('a live site on the 3D screen', () => {
  test.use({ world: 'on' });

  test('lies exactly over the display, resized or not', { tag: '@webgl' }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('https://drive-king.co.uk/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<body style="background:#0f0">' })
    );
    await openHydrated(page, '/projects/drive-king');
    await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 120_000 });
    await page.getByRole('button', { name: 'Use the live site: Drive King' }).click();
    const dialog = page.getByRole('dialog', { name: 'Drive King: live site' });
    await expect(dialog).toHaveClass(/live-site--screen/);
    await expect(dialog).toHaveAttribute('data-arrived', '', { timeout: 60_000 });
    await expect(dialog).toHaveAttribute('data-state', 'ready');

    /** The world's own measure of its display (written to the dialog) against the site's box */
    const apart = async () => {
      const box = (await dialog.locator('iframe').boundingBox())!;
      const display = JSON.parse((await dialog.getAttribute('data-display')) ?? 'null');
      if (!display) return Infinity;
      return Math.max(
        Math.abs(box.x - display.x),
        Math.abs(box.y - display.y),
        Math.abs(box.width - display.width),
        Math.abs(box.height - display.height)
      );
    };
    await expect.poll(apart, { timeout: 30_000 }).toBeLessThan(1.5);
    await page.setViewportSize({ width: 1100, height: 700 });
    await expect.poll(apart, { timeout: 30_000 }).toBeLessThan(1.5);
  });
});

test.describe('the helix ride', () => {
  test.use({ world: 'on' });

  test(
    'holds the first project back until its stage docks, and snaps to projects',
    { tag: '@webgl' },
    async ({ page }) => {
      await openHydrated(page, '/projects');
      await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 120_000 });
      // The header's live logo starts its own WebGL canvas once the world is
      // ready. Software WebGL stalls the page for seconds while it does, so
      // let it start (or give up on it) before timing any scroll
      await page
        .locator('.brand-mark-live--3d')
        .waitFor({ state: 'attached', timeout: 60_000 })
        .catch(() => {});
      const title = page.locator('.proj-hud__title');
      await expect(title).toBeHidden();

      // Where each project is in front: the stage docks, then one step
      // apiece. Measured live: late layout (web fonts swapping in) moves it
      const lane = () =>
        page.evaluate(() => {
          const tour = document.querySelector<HTMLElement>('.projects__tour')!;
          const stage = document.querySelector<HTMLElement>('.projects__stage')!;
          const last = document.querySelectorAll('.projects__index a').length - 1;
          const docked =
            tour.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(stage).top);
          return { y: scrollY, docked, step: (tour.offsetHeight - stage.offsetHeight) / last };
        });
      /** Scroll comes to rest with project `index` in front (software WebGL makes every step slow) */
      const restsOn = (index: number) =>
        expect
          .poll(
            async () => {
              const { y, docked, step } = await lane();
              return Math.abs(y - (docked + step * index)) < 6;
            },
            { timeout: 40_000, intervals: [400] }
          )
          .toBe(true);

      // Most of the way to the first project: it glides the rest and docks
      const { width, height } = page.viewportSize()!;
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, (await lane()).docked * 0.7);
      await restsOn(0);
      await expect(title).toBeVisible();
      await expect(title).toHaveText('ZGS Carpentry');

      // A little past a project glides back to it, not to a point in between
      await page.mouse.wheel(0, (await lane()).step * 0.3);
      await restsOn(0);
      await page.mouse.wheel(0, (await lane()).step * 0.7);
      await restsOn(1);
    }
  );

  test(
    'reacts to the pointer in open space only, so clicks in the modal stay in it',
    { tag: '@webgl' },
    async ({ page }) => {
      await openHydrated(page, '/projects');
      await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 120_000 });
      await page
        .locator('.brand-mark-live--3d')
        .waitFor({ state: 'attached', timeout: 60_000 })
        .catch(() => {});

      // A plain click on the index rides to that project: its screen in front, centred
      await page.locator('.projects a[href="/projects/zgs-carpentry"]').first().click();
      await expect(page.locator('.proj-hud__title')).toHaveText('ZGS Carpentry', {
        timeout: 40_000,
      });
      const root = page.locator('html');
      const { width, height } = page.viewportSize()!;
      const centre = { x: width / 2, y: height / 2 };

      // Over open space the screen in front takes the pointer (the world only
      // raycasts when the pointer moves, so keep nudging it while the camera settles)
      let nudge = 0;
      await expect
        .poll(
          async () => {
            nudge = 1 - nudge;
            await page.mouse.move(centre.x + nudge, centre.y);
            return root.getAttribute('data-world-hover');
          },
          { timeout: 40_000, intervals: [500] }
        )
        .not.toBeNull();

      await page.getByRole('link', { name: 'View details for ZGS Carpentry' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/projects\/zgs-carpentry$/);

      // Over the dialog it doesn't, even with the screen right behind it
      await page.mouse.move(centre.x + 1, centre.y + 1);
      await expect(root).not.toHaveAttribute('data-world-hover');
      // Clicks there stay in the dialog (they used to open the project again,
      // stacking history entries that each needed a click on close)
      for (let i = 0; i < 3; i++) await page.mouse.click(centre.x, centre.y + i * 20);

      await page.getByRole('button', { name: 'Close project details' }).click();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/projects$/);
    }
  );
});

test.describe('project pages', () => {
  test('render on a direct visit with breadcrumbs and neighbours', async ({ page }) => {
    const response = await page.goto('/projects/drive-king');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drive King');
    await expect(page).toHaveTitle(/Drive King/);

    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb.getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/projects'
    );
    await expect(page.locator('a[rel="prev"]')).toHaveAttribute('href', '/projects/sidenote');
    const next = page.locator('a[rel="next"]');
    await expect(next).toHaveAttribute('href', '/projects/this-portfolio');

    await next.click();
    await expect(page).toHaveURL(/\/projects\/this-portfolio$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This Portfolio');
    // The site's own page says how it is made
    await expect(page.getByRole('heading', { name: 'How this world works' })).toBeVisible();
  });

  test('describe the project in JSON-LD', async ({ page }) => {
    await page.goto('/projects/drive-king');
    const graphs = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((scripts) => scripts.map((s) => JSON.parse(s.textContent || '{}')));
    const nodes = graphs.flatMap((g) => g['@graph'] ?? [g]);
    const work = nodes.find((n) => n['@type'] === 'CreativeWork');
    expect(work?.name).toBe('Drive King');
    const crumbs = nodes.find((n) => n['@type'] === 'BreadcrumbList');
    expect(crumbs?.itemListElement).toHaveLength(3);
  });

  test('unknown slugs are a 404', async ({ page }) => {
    const response = await page.goto('/projects/not-a-real-project');
    expect(response?.status()).toBe(404);
  });
});

test.describe('full-page screenshots', () => {
  test('are the ones content.json marks, however tall they are', async ({ page }) => {
    // Audi Form Builder's are full pages, though barely taller than wide
    await openHydrated(page, '/projects/audi-form-builder');
    const gallery = page.getByRole('region', { name: 'Audi Form Builder screenshots' });
    await expect(gallery.getByRole('region', { name: /Full-page screenshot/ })).toBeVisible();

    // AirDoctor's logo isn't
    await openHydrated(page, '/projects/airdoctor-webhook');
    const logo = page.getByRole('region', { name: 'AirDoctor Webhook screenshots' });
    await expect(logo.locator('.project-gallery__slide')).toBeVisible();
    await expect(logo.getByRole('region', { name: /Full-page screenshot/ })).toHaveCount(0);
  });

  test('show in a browser frame that scrolls itself and by hand', async ({ page }) => {
    await openHydrated(page, '/projects/drive-king');
    const gallery = page.getByRole('region', { name: 'Drive King screenshots' });
    await gallery.getByRole('button', { name: 'Next screenshot' }).click();

    // The slide it moved to: while they cross over, the one it left (a full
    // page too) is still there
    const slide = gallery.getByRole('group', { name: /^2 of / });
    const viewport = slide.getByRole('region', { name: /Full-page screenshot/ });
    await expect(viewport).toBeVisible();
    await expect(slide.locator('.page-shot__url')).toHaveText(/drive-king\.co\.uk/);
    // Wide, not a thin portrait strip
    const box = await viewport.boundingBox();
    expect(box && box.width > box.height).toBe(true);

    // Pans down on its own after a short pause
    const scrollTop = () => viewport.evaluate((el) => el.scrollTop);
    await expect.poll(scrollTop, { timeout: 8_000 }).toBeGreaterThan(100);

    // A wheel scroll hands control to the visitor
    await viewport.hover();
    await page.mouse.wheel(0, 600);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    const held = await scrollTop();
    await page.waitForTimeout(1500);
    expect(Math.abs((await scrollTop()) - held)).toBeLessThan(2);
  });
});
