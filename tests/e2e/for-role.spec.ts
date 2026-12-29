import { readFileSync } from 'node:fs';

import AxeBuilder from '@axe-core/playwright';
import { test as plain } from '@playwright/test';

import { suggestEvidence } from '../../utils/advertMatch';
import { evidenceByCode, evidenceCatalogue } from '../../utils/evidence';
import {
  companySlug,
  decodeRoleToken,
  encodeRoleToken,
  evidenceCode,
  roleHref,
  roleLimits,
  roleProblems,
  webAddressIn,
} from '../../utils/roleToken';
import { expect, openHydrated, revealAll, test } from './fixtures';

import type { Page } from '@playwright/test';
import type { RoleLink } from '../../utils/roleToken';
import type { ResumeData } from '../../types';

/** The pages made for one job application (/for/<company>?t=…), and where they are made */

const content: ResumeData = JSON.parse(readFileSync('content/content.json', 'utf8'));
const catalogue = evidenceCatalogue(content);
const codes = (...ids: string[]) => ids.map(evidenceCode);

const acme: RoleLink = {
  company: 'Acme',
  role: 'Senior React Engineer',
  note: 'Good to meet you on Tuesday, Sam.',
  evidence: codes(
    'project:drive-king',
    'role:ibm-2021',
    'skill:Next.js',
    'recommendation:alexander-romero',
    'cv'
  ),
};
const general = 'For your role';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test.describe('the token', () => {
  test('says the same thing coming out as going in', () => {
    const links: RoleLink[] = [
      acme,
      { ...acme, note: '' },
      {
        ...acme,
        company: 'Müller & Söhne',
        role: 'Entwickler (m/w/d)',
        note: '日本語 👋 “quoted”',
      },
      { ...acme, company: 'Booking.com', role: 'Next.js / Node.js Engineer' },
      { ...acme, evidence: acme.evidence.toReversed().slice(0, roleLimits.evidence.min) },
    ];
    for (const link of links) expect(decodeRoleToken(encodeRoleToken(link))).toEqual(link);
  });

  test('is short enough for an application form', () => {
    expect(`https://portfolio.lewishadden.com${roleHref(acme)}`.length).toBeLessThan(200);
  });

  test('is refused once any of it has changed', () => {
    const token = encodeRoleToken(acme)!;
    for (let i = 0; i < token.length; i++) {
      for (const letter of ['A', 'z', '7', '-']) {
        const changed = token.slice(0, i) + letter + token.slice(i + 1);
        if (changed !== token) expect(decodeRoleToken(changed), `at ${i}`).toBeNull();
      }
      expect(decodeRoleToken(token.slice(0, i)), `cut at ${i}`).toBeNull();
    }
    for (const nonsense of [`2${token.slice(1)}`, `${token}A`, '', '1', 'null', ['a', 'b'], 7])
      expect(decodeRoleToken(nonsense)).toBeNull();
    expect(decodeRoleToken(token.repeat(40))).toBeNull();
  });

  test('is refused with anything in it the builder would not put there', () => {
    // Written by somebody who knows the format, check digits and all
    const forge = (company: string, role: string, note: string) => {
      const honest = Buffer.from(encodeRoleToken(acme)!.slice(4), 'base64url');
      const evidence = honest.subarray(0, 1 + acme.evidence.length * 3);
      const text = Buffer.from([company, role, note].join('\n'));
      const body = Buffer.concat([evidence, text]).toString('base64url');
      let h = 0x811c9dc5;
      for (const byte of Buffer.from(`1${body}`)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
      const sum = (h ^ (h >>> 18)) & 0x3ffff;
      const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      return `1${[0, 6, 12].map((shift) => digits[(sum >>> shift) & 63]).join('')}${body}`;
    };
    // It does know the format: this is what the builder makes
    expect(forge(acme.company, acme.role, acme.note)).toBe(encodeRoleToken(acme));
    for (const [company, role, note] of [
      ['<b>Acme</b>', 'Engineer', ''],
      ['Acme', '<script>alert(1)</script>', ''],
      ['Acme', 'Engineer', 'Visit https://evil.example'],
      ['Acme', 'Engineer\nmore', ''],
      ['Acme', 'Engineer', 'Hired\u202e'],
      ['Acme', 'Engineer', 'x'.repeat(roleLimits.note + 1)],
      ['', 'Engineer', ''],
    ])
      expect(decodeRoleToken(forge(company, role, note))).toBeNull();
    // Made the proper way, markup goes and an address stops it
    const made = decodeRoleToken(encodeRoleToken({ ...acme, company: '<b>Acme</b>\u202e' }));
    expect(made?.company).toBe('bAcme/b');
    expect(encodeRoleToken({ ...acme, note: 'See evil.com' })).toBeNull();
  });

  test('keeps to its limits', () => {
    const long = (limit: number) => 'x'.repeat(limit + 1);
    expect(roleProblems({ ...acme, company: long(roleLimits.company) })).toHaveProperty('company');
    expect(roleProblems({ ...acme, role: long(roleLimits.role) })).toHaveProperty('role');
    expect(roleProblems({ ...acme, note: long(roleLimits.note) })).toHaveProperty('note');
    expect(roleProblems({ ...acme, evidence: acme.evidence.slice(0, 2) })).toHaveProperty(
      'evidence'
    );
    const same = codes('cv', 'cv', 'cv');
    expect(roleProblems({ ...acme, evidence: same })).toHaveProperty('evidence');
    expect(roleProblems(acme)).toEqual({});
    // The longest there can be, in the widest characters
    const widest = {
      ...acme,
      company: '👋'.repeat(roleLimits.company),
      role: '👋'.repeat(roleLimits.role),
      note: '👋'.repeat(roleLimits.note),
    };
    expect(decodeRoleToken(encodeRoleToken(widest))).toEqual(widest);
  });

  test('tells a web address from a name that looks like one', () => {
    for (const text of ['Next.js, Vue.js and ASP.NET', 'e.g. this. And that', 'Fine.'])
      expect(webAddressIn(text), text).toBeNull();
    for (const text of [
      'evil.com',
      'go to www.x',
      'http://x',
      'a@b.co',
      'x.evil.js.com',
      'mailto:a',
    ])
      expect(webAddressIn(text), text).not.toBeNull();
  });

  test('never makes a company’s address the builder’s own', () => {
    expect(companySlug('New')).not.toBe('new');
    expect(companySlug('Müller & Söhne GmbH')).toBe('muller-sohne-gmbh');
    expect(companySlug('日本')).toBe('you');
  });
});

test.describe('the evidence', () => {
  test('has a code of its own for everything', () => {
    const all = catalogue.map(({ id }) => id);
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all.map(evidenceCode)).size).toBe(all.length);
  });

  test('is all there for the page’s general choice', () => {
    const ids = catalogue.map(({ id }) => id);
    for (const id of content.forRole.evidence) expect(ids).toContain(id);
  });

  test('skips what no longer exists', () => {
    const found = evidenceByCode(catalogue, codes('project:gone', 'project:sidenote', 'cv'));
    expect(found.map(({ id }) => id)).toEqual(['project:sidenote', 'cv']);
  });

  test('is suggested by what an advert asks for, with the reason', () => {
    const [first] = suggestEvidence(
      catalogue,
      'QA automation: Selenium, WebdriverIO, Cucumber and BrowserStack'
    );
    expect(first.evidence.id).toBe('role:ibm-qa-2018');
    expect(first.reason).toContain('Selenium');

    const react = suggestEvidence(catalogue, 'Next.js and TypeScript. React Native a plus.');
    expect(react[0].reason).toMatch(/Next\.js/);
    for (const { reason } of react) expect(reason).not.toMatch(/\bReact\b/);
    expect(suggestEvidence(catalogue, 'Head chef for a busy kitchen.')).toEqual([]);
  });
});

test.describe('the page', () => {
  test('is made for the company and job in the link', async ({ page }) => {
    await openHydrated(page, roleHref(acme)!);
    await expect(heading(page)).toHaveText('For Acme: Senior React Engineer');
    await expect(page.getByRole('figure')).toContainText(`“${acme.note}”`);
    await expect(page.getByRole('figure')).toContainText('Note sent with this link');

    const main = page.locator('#main-content');
    await expect(main.getByRole('heading', { level: 3 })).toHaveText([
      'Drive King',
      'IBM',
      'Next.js',
      'Alexander Romero',
      'My CV',
    ]);
    await expect(main).toContainText('came with the link you opened');
    await expect(main.getByRole('link', { name: 'Open my CV' }).first()).toHaveAttribute(
      'href',
      content.about.cta.primary.url
    );
    await main.getByRole('link', { name: /what I did at IBM as Lead Front End/ }).click();
    await expect(page).toHaveURL(/\/experience#role-5$/);
  });

  test('is a general one for a link that can’t be read', async ({ page }) => {
    const token = encodeRoleToken(acme)!;
    for (const path of [
      '/for',
      '/for/acme',
      `/for/acme?t=${token.slice(0, -3)}`,
      '/for/x?t=1&t=2',
    ]) {
      await page.goto(path);
      await expect(heading(page)).toHaveText(general);
      await expect(page.locator('#main-content')).not.toContainText('Acme');
      await expect(page.locator('#main-content').getByRole('heading', { level: 3 })).toHaveCount(
        content.forRole.evidence.length
      );
    }
  });

  test('shows what is left when some evidence has gone', async ({ page }) => {
    const evidence = codes('project:gone', 'project:sidenote', 'role:never-was', 'cv');
    await page.goto(roleHref({ ...acme, evidence })!);
    await expect(page.locator('#main-content').getByRole('heading', { level: 3 })).toHaveText([
      'Sidenote',
      'My CV',
    ]);
  });

  test('is kept out of search, and names nobody outside itself', async ({ page, request }) => {
    const href = roleHref(acme)!;
    const response = await request.get(href);
    expect(response.headers()['x-robots-tag']).toContain('noindex');
    expect(response.headers()['referrer-policy']).toBe('same-origin');

    await page.goto(href);
    const head = await page.locator('head').innerHTML();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    for (const meta of await page.locator('head :is(title, meta, link)').all()) {
      expect(await meta.evaluate((el) => el.outerHTML)).not.toMatch(/acme|react engineer/i);
    }
    expect(head).not.toContain('rel="canonical"');
    const card = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(new URL(card!).pathname).toBe('/for/opengraph-image');
    expect((await request.get(new URL(card!).pathname)).headers()['content-type']).toContain(
      'image/jpeg'
    );
    expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/for');
    expect(await (await request.get('/robots.txt')).text()).not.toContain('/for');
  });

  test('is never counted by analytics', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (req) => asked.push(req.url()));
    await openHydrated(page, roleHref(acme)!);
    // Analytics starts within four seconds on any other page
    await page.waitForTimeout(5000);
    expect(asked.filter((url) => /googletagmanager|google-analytics|api\/geo/.test(url))).toEqual(
      []
    );
  });

  test('fits a phone, however long the names', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(
      roleHref({
        ...acme,
        company: 'W'.repeat(roleLimits.company),
        role: 'M'.repeat(roleLimits.role),
        note: 'W'.repeat(roleLimits.note),
      })!
    );
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(over).toBeLessThanOrEqual(0);
  });
});

plain.describe('without JavaScript', () => {
  plain.use({ javaScriptEnabled: false });

  plain('the page is all there, but for the tour', async ({ page }) => {
    await page.goto(roleHref(acme)!);
    await expect(heading(page)).toHaveText('For Acme: Senior React Engineer');
    await expect(page.getByRole('link', { name: 'Read about Drive King' })).toBeVisible();
    await expect(page.getByRole('button', { name: /tour/ })).toBeHidden();
  });
});

test.describe('the builder', () => {
  test('makes a link that opens the page it showed', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openHydrated(page, '/for/new');

    // Asked for too soon, it says what is missing and goes there
    await page.getByRole('button', { name: 'Copy the link' }).click();
    await expect(page.getByLabel('Company')).toBeFocused();
    await expect(page.getByText('Say which company it is for')).toBeVisible();

    await page.getByLabel('Company').fill('Acme <script>alert(1)</script>');
    await page.getByLabel('Job title').fill('QA Engineer');
    await page.getByLabel(/A line to greet/).fill('See evil.com');
    await page.getByLabel(/Paste the job advert/).fill('Selenium, WebdriverIO and Cucumber');
    await expect(page.getByText('Leave out web addresses')).toBeVisible();
    await page.getByLabel(/A line to greet/).fill('Hello Sam');

    const suggested = page.getByRole('button', { name: 'Add IBM: QA Tester' });
    await expect(suggested).toBeVisible();
    await expect(page.getByText(/^Matches Selenium/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Use the best six' }).click();

    const picked = page.locator('.role-builder__picker li');
    await expect(picked).toHaveCount(6);
    await expect(picked.first()).toContainText('IBM: QA Tester');
    // Moved with the keyboard, focus goes with it
    await page.getByRole('button', { name: 'Move IBM: QA Tester down' }).focus();
    await page.keyboard.press('Enter');
    await expect(picked.nth(1)).toContainText('IBM: QA Tester');
    await expect(page.getByRole('button', { name: 'Move IBM: QA Tester down' })).toBeFocused();
    await expect(page.getByText('IBM: QA Tester is now 2 of 6.')).toBeVisible();
    await picked
      .last()
      .getByRole('button', { name: /^Remove/ })
      .click();
    await expect(picked).toHaveCount(5);
    await expect(picked.last().getByRole('button', { name: /^Remove/ })).toBeFocused();

    const preview = page.getByRole('group', { name: 'Preview' });
    await expect(preview).toContainText('For Acme scriptalert(1)/script: QA Engineer');
    await expect(preview).toContainText('“Hello Sam”');
    const names = await preview.locator('.for-role__name').allTextContents();

    await page.getByRole('button', { name: 'Copy the link' }).click();
    await expect(page.getByText(/^Copied/)).toBeVisible();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toBe(await page.getByLabel('The link', { exact: true }).inputValue());

    await openHydrated(page, url);
    await expect(heading(page)).toHaveText('For Acme scriptalert(1)/script: QA Engineer');
    await expect(page.locator('#main-content .for-role__name')).toHaveText(names);
  });

  test('sends the advert nowhere', async ({ page }) => {
    await openHydrated(page, '/for/new');
    const sent: string[] = [];
    page.on('request', (req) => sent.push(`${req.url()} ${req.postData() ?? ''}`));
    await page.getByLabel(/Paste the job advert/).fill('Zanzibar needs a React engineer');
    await expect(page.getByText(/^Matches React/).first()).toBeVisible();
    expect(sent.filter((request) => /zanzibar/i.test(decodeURIComponent(request)))).toEqual([]);
  });

  test('is only reached from the palette’s terminal, for those who know the word', async ({
    page,
    request,
  }) => {
    for (const path of ['/', '/about', '/contact', '/for'])
      expect(await (await request.get(path)).text()).not.toContain('/for/new');
    await openHydrated(page, '/');
    await page.keyboard.press('ControlOrMeta+k');
    const command = page.getByRole('combobox', { name: 'Command' });
    await command.fill('tailor');
    await command.press('Enter');
    await expect(page).toHaveURL('/for/new');
  });
});

for (const theme of ['dark', 'light'] as const) {
  test.describe(`${theme} theme`, () => {
    test.use({ theme, reducedMotion: 'reduce' });
    for (const [name, path] of [
      ['the page', roleHref(acme)!],
      ['the builder', '/for/new'],
    ]) {
      test(`${name} has no WCAG 2.1 A/AA violations`, async ({ page }) => {
        await openHydrated(page, path);
        if (path === '/for/new') {
          await page.getByLabel(/Paste the job advert/).fill('React and Next.js, leading a team');
          await expect(page.getByRole('button', { name: 'Use the best six' })).toBeVisible();
        }
        await revealAll(page);
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
        ).toEqual([]);
      });
    }
  });
}

test.describe('the tour', () => {
  // Reduced motion: it cuts from stop to stop, and waits to be told
  test.use({ world: 'on', reducedMotion: 'reduce' });

  test(
    'goes to each piece of evidence and back to the page',
    { tag: '@webgl' },
    async ({ page }) => {
      const href = roleHref(acme)!;
      await openHydrated(page, href);
      await page.waitForSelector('.world--ready', { state: 'attached', timeout: 120_000 });
      await page.waitForSelector('html:not([data-boot])', { state: 'attached', timeout: 60_000 });

      const start = page.getByRole('button', { name: 'Take the two-minute tour' });
      await start.focus();
      await page.keyboard.press('Enter');
      const tour = page.getByRole('region', { name: 'Tour for your role' });
      await expect(tour).toBeFocused();
      await expect(tour).toContainText('1 of 5');
      await expect(tour.getByRole('heading', { name: 'Drive King' })).toBeVisible();
      await expect(page.locator('#main-content')).toHaveAttribute('inert', '');

      // Paused already; on, back, and no further back than the first
      await expect(tour.getByRole('button', { name: 'Resume' })).toBeVisible();
      await page.keyboard.press('Space');
      await expect(tour.getByRole('button', { name: 'Pause' })).toBeVisible();
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowRight');
      await expect(tour.getByRole('heading', { name: 'IBM' })).toBeVisible();
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(tour).toContainText('1 of 5');
      for (const name of ['IBM', 'Next.js', 'Alexander Romero', 'My CV']) {
        await tour.getByRole('button', { name: 'Next' }).click();
        await expect(tour.getByRole('heading', { name })).toBeVisible();
      }
      await expect(tour.getByRole('link', { name: 'Open my CV' })).toHaveAttribute(
        'target',
        '_blank'
      );
      const { violations } = await new AxeBuilder({ page }).include('.role-tour').analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);

      // The end is the page it began on, where it was left
      await tour.getByRole('button', { name: 'Finish' }).click();
      await expect(tour).toBeHidden();
      await expect(page).toHaveURL(href);
      await expect(page.locator('#main-content')).not.toHaveAttribute('inert');
      await expect(start).toBeFocused();

      // Its own link leaves for the page behind the evidence
      await page.keyboard.press('Enter');
      await tour.getByRole('link', { name: 'Read about Drive King' }).click();
      await expect(page).toHaveURL('/projects/drive-king');
      await expect(tour).toBeHidden();
      await expect(page.locator('html')).toHaveAttribute('data-world-mode', 'page');

      // And the guided tour of every station is still the one it was
      await page.keyboard.press('ControlOrMeta+k');
      await page.getByRole('combobox', { name: 'Command' }).fill('guided tour');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('region', { name: 'Guided tour' })).toContainText('01 / 06');
    }
  );
});
