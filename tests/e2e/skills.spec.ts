import { readFileSync } from 'node:fs';

import { allSkillEvidence, skillAliases, weight } from '../../utils/skillEvidence';
import { expect, openHydrated, test } from './fixtures';

import type { ResumeData } from '../../types';

const content: ResumeData = JSON.parse(readFileSync('content/content.json', 'utf8'));
const evidence = allSkillEvidence(content);
const find = (name: string) => evidence.find((skill) => skill.name === name)!;
const row = (name: string) => `#main-content [data-world-target="skill:${name}"]`;

test.describe('skill evidence', () => {
  test('counts each project and role that lists a skill, under any of its names', () => {
    const react = find('React');
    const listed = content.projects.items.filter((project) =>
      project.technologies.some((tech) => tech.name === 'React')
    );
    expect(react.projects.map((project) => project.title)).toEqual(
      listed.map((project) => project.title.trim())
    );
    // "NodeJS" in the skills, "Node.js" in the roles
    expect(find('NodeJS').roles.length).toBeGreaterThan(0);
    // "Jest + Enzyme" is one line in a role and evidence for both
    expect(find('Enzyme').roles.length).toBeGreaterThan(0);
  });

  test('every other name for a skill is one that content.json really uses', () => {
    const names = new Set([
      ...content.projects.items.flatMap((project) => project.technologies.map((t) => t.name)),
      ...content.experience.items.flatMap((role) => [...role.mainTech, ...role.technologies]),
    ]);
    const skills = new Set(content.skills.icons.map((skill) => skill.name));
    for (const [skill, aliases] of Object.entries(skillAliases)) {
      expect(skills, skill).toContain(skill);
      for (const alias of aliases) expect(names, `${skill}: ${alias}`).toContain(alias);
    }
  });

  test('months in overlapping or adjoining roles are counted once', () => {
    const { roles, months } = find('React');
    const longest = Math.max(...roles.map(({ to }) => to)) - Math.min(...roles.map((r) => r.from));
    expect(months).toBeLessThanOrEqual(longest + 1);
  });
});

test('every skill is on the page with its evidence, and none with a percentage', async ({
  page,
}) => {
  await openHydrated(page, '/skills');
  for (const skill of evidence) {
    const item = page.locator(row(skill.name));
    await expect(item, skill.name).toHaveCount(1);
    await expect(item.locator('a[href^="/projects/"]')).toHaveCount(skill.projects.length);
    const companies = new Set(skill.roles.map((role) => role.company)).size;
    await expect(item.locator('a[href^="/experience"]')).toHaveCount(companies);
  }
  await expect(page.locator('#main-content')).not.toContainText('%');
  // The number is still in content.json: it must not reach the browser either
  const html = await (await page.request.get('/skills')).text();
  expect(html).not.toMatch(/\\?"level\\?":/);
});

test('skills with nothing to show are only listed as also used', async ({ page }) => {
  await openHydrated(page, '/skills');
  const also = await page.locator('.skills__also-list li').allInnerTexts();
  expect(also.map((name) => name.trim()).sort()).toEqual(
    evidence
      .filter((skill) => weight(skill) === 0)
      .map((skill) => skill.name)
      .sort()
  );
});

test('the category links work from the keyboard and take the focus along', async ({ page }) => {
  await openHydrated(page, '/skills');
  const link = page.getByRole('navigation', { name: 'Skill categories' }).getByRole('link', {
    name: /Testing/,
  });
  await link.focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Testing', exact: true });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('a role link opens the experience page at that role', async ({ page }) => {
  await openHydrated(page, '/skills');
  const link = page.locator(row('Selenium')).locator('a[href^="/experience"]');
  const index = (await link.getAttribute('href'))!.split('-').pop();
  await link.click();
  await expect(page).toHaveURL(/\/experience#role-\d+$/);
  await expect(page.locator(`#main-content [data-world-target="role:${index}"]`)).toBeInViewport({
    timeout: 15_000,
  });
});

for (const width of [390, 1366, 1600]) {
  test(`the skills page never scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openHydrated(page, '/skills');
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(over).toBeLessThanOrEqual(0);
  });
}
