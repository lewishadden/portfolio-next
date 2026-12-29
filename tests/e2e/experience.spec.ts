import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, openHydrated, test } from './fixtures';

import type { ResumeData } from '@/types';

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), 'content/content.json'), 'utf8')
) as ResumeData;
const { items } = content.experience;
const employers = [...new Set(items.map((item) => item.company))];

test('roles are grouped by employer, newest first, with nothing left out', async ({ page }) => {
  await openHydrated(page, '/experience');
  const main = page.locator('#main-content');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(employers);
  await expect(main.getByRole('heading', { level: 3 })).toHaveText(items.map((item) => item.title));

  for (const [i, item] of items.entries()) {
    const role = main.locator(`[data-role="${i}"]`);
    const [from, to] = item.years.split(/\s*[-–]\s*/);
    await expect(role.locator('.xp__when')).toContainText(from);
    await expect(role.locator('.xp__when')).toContainText(to);
    await expect(role).toContainText(item.description ?? '');
    await expect(role.getByRole('list', { name: 'Core stack' }).getByRole('listitem')).toHaveText(
      item.mainTech
    );
    await expect(role.getByRole('list', { name: 'Also used' }).getByRole('listitem')).toHaveText(
      item.technologies
    );
  }
});

test('the promotions at IBM read as a ladder, each step leading to its role', async ({ page }) => {
  await openHydrated(page, '/experience');
  const ibm = page.getByRole('region', { name: 'IBM' });
  await expect(ibm.getByText(/^Promoted from /)).toHaveText([
    'Promoted from Lead Front End Developer',
    'Promoted from Front End Developer',
    'Promoted from QA Tester',
  ]);
  const steps = ibm.getByRole('list', { name: /^Promotions at IBM/ }).getByRole('link');
  await expect(steps).toHaveCount(4);
  await expect(steps.first()).toContainText('QA Tester');

  await steps.first().click();
  const tester = page.getByRole('heading', { name: 'QA Tester' });
  await expect(tester).toBeInViewport();
  await expect(tester).toBeFocused();
});

test('the replay is not offered with the 3D world off', async ({ page }) => {
  await openHydrated(page, '/experience');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'off');
  await expect(page.getByRole('button', { name: 'Replay the climb' })).toHaveCount(0);
});

test.describe('replay the climb', () => {
  // Steps from role to role instead of moving, which a software renderer keeps up with
  test.use({ world: 'on', reducedMotion: 'reduce' });

  test(
    'passes every role from the first, and stops where it is told to',
    { tag: '@webgl' },
    async ({ page }) => {
      await openHydrated(page, '/experience');
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      await page.getByRole('button', { name: 'Replay the climb' }).click();
      const title = page.locator('.climb__title--on');
      await expect(title).toContainText('QA Tester');
      await expect(page.locator('#main-content')).toHaveCSS('opacity', '0');
      await expect(title).toContainText('Lead Front End Developer', { timeout: 30_000 });

      await page.keyboard.press('Escape');
      await expect(page.locator('.climb')).toHaveCount(0);
      await expect(page.locator('#main-content')).toHaveCSS('opacity', '1');
      // The page is left where the climb had got to
      const role = page.getByRole('heading', { name: 'Lead Front End Developer', exact: true });
      await expect(role).toBeInViewport();
      await expect(role).toBeFocused();
    }
  );
});
