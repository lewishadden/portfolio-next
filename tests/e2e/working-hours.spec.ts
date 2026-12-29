import { describeHours, workingHours } from '../../utils/workingHours';

import { expect, openHydrated, test } from './fixtures';

const winter = new Date('2026-01-14T12:00:00Z');
const summer = new Date('2026-07-15T12:00:00Z');
const say = (zone: string, time: Date) => describeHours(workingHours(zone, time)!);

test.describe('working hours in common', () => {
  test('puts the overlap in plain words', () => {
    expect(say('America/New_York', winter)).toBe(
      'You’re 5 hours behind me. We share 2pm to 6pm UK time, which is 9am to 1pm for you.'
    );
    expect(say('Europe/Berlin', winter)).toBe(
      'You’re 1 hour ahead of me. We share 9am to 5pm UK time, which is 10am to 6pm for you.'
    );
    expect(say('Europe/Lisbon', summer)).toContain('We’re on the same clock');
  });

  test('counts half and quarter hours', () => {
    expect(say('Asia/Kolkata', winter)).toBe(
      'You’re 5 and a half hours ahead of me. We share 9am to 12:30pm UK time, which is 2:30pm to 6pm for you.'
    );
    expect(say('Asia/Kathmandu', winter)).toContain('5 hours 45 minutes ahead');
  });

  test('follows summer time on each side', () => {
    // India has none, so it is an hour nearer in the UK's summer
    expect(say('Asia/Kolkata', summer)).toContain('4 and a half hours ahead');
    // The US changes its clocks a fortnight before the UK does
    expect(say('America/New_York', new Date('2026-03-16T12:00:00Z'))).toContain('4 hours behind');
  });

  test('says so when there are none', () => {
    const auckland = workingHours('Pacific/Auckland', winter)!;
    expect(auckland.shared).toBeNull();
    // Their day runs past midnight here
    expect(auckland.theirs).toHaveLength(2);
    expect(describeHours(auckland)).toContain(
      '13 hours ahead of me, so our office hours never meet'
    );
    // Tokyo's day ends exactly as the UK's begins
    expect(workingHours('Asia/Tokyo', winter)!.shared).toBeNull();
  });

  test('gives up quietly on a zone it does not know', () => {
    expect(workingHours('Mars/Olympus', winter)).toBeNull();
    expect(workingHours('', winter)).toBeNull();
  });
});

test.describe('on the contact page', () => {
  test.use({ timezoneId: 'America/New_York' });

  test("shows the visitor's own hours, without a hydration mismatch", async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await openHydrated(page, '/contact');
    await expect(page.getByRole('heading', { name: 'Office hours' })).toBeAttached();
    await expect(page.locator('.working-hours__text')).toContainText('behind me');
    expect(errors.filter((error) => /hydrat|#418|#423|#425/i.test(error))).toEqual([]);
  });

  test('moves to the confirmation once a message is sent', async ({ page }) => {
    await page.route('**/api/sendmail', (route) => route.fulfill({ status: 200, body: '{}' }));
    await openHydrated(page, '/contact');
    await page.locator('#formFirstName').fill('Ada');
    await page.locator('#formLastName').fill('Lovelace');
    await page.locator('#formEmail').fill('ada@example.com');
    await page.locator('#formMessage').fill('Hello from the test suite');
    await page.locator('.contact-form__submit').click();
    const heading = page.getByRole('heading', { name: 'Message sent!' });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  });
});
