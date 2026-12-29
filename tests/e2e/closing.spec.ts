import { expect, openHydrated, routes, test } from './fixtures';

for (const path of [...routes, '/projects/drive-king']) {
  test(`${path} ends on a closing view: a full screen, one line, one action`, async ({ page }) => {
    await openHydrated(page, path);
    const closing = page.getByRole('contentinfo');
    await expect(closing).toHaveAttribute('data-world-section', 'closing');
    const { height } = (await closing.boundingBox())!;
    expect(height).toBeGreaterThanOrEqual(page.viewportSize()!.height);
    await expect(closing.getByRole('heading')).toHaveCount(1);

    // The contact page already has the form: there it writes an email instead
    const action =
      path === '/contact'
        ? closing.getByRole('link', { name: 'Email me' })
        : closing.getByRole('link', { name: 'Get in touch' });
    await expect(action).toHaveAttribute('href', path === '/contact' ? /^mailto:/ : '/contact');

    // While it has the frame, the margin's own controls step aside
    await closing.getByRole('link', { name: 'LinkedIn' }).scrollIntoViewIfNeeded();
    await expect(page.locator('html')).toHaveAttribute('data-closing', 'full');
    await expect(page.getByRole('button', { name: /^Back to top \(/ })).toBeHidden();
    await expect(
      closing.getByRole('navigation', { name: 'Footer navigation' }).getByRole('link')
    ).toHaveCount(6);
  });
}
