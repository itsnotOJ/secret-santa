import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addPeople, expect, makeTicket, openSetup, reveal, shuffle, test } from './fixtures.ts';

const PEOPLE = [{ name: 'Ann', hints: 'Books' }, { name: 'Ben' }, { name: 'Chioma' }];

/** Fails on axe's two worst levels. */
async function expectAccessible(page: Page, screen: string) {
  // Legacy mode skips a slow extra tab that is only needed for cross-origin iframes (none here).
  const { violations } = await new AxeBuilder({ page })
    .options({ preload: false }) // don't refetch stylesheets: no rule used here needs them
    .setLegacyMode()
    .analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious, screen).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.beforeEach(async ({ page }) => {
      // Reduced motion: axe would otherwise measure text halfway through the reveal's fade.
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    });

    test('Cover', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Start now' })).toBeVisible();
      await expectAccessible(page, 'cover');
    });

    test('Setup: empty, with an error, and with Undo', async ({ page }) => {
      await openSetup(page);
      await expectAccessible(page, 'empty');
      await page.getByLabel('Group name').fill('x'.repeat(61));
      await addPeople(page, [...PEOPLE, { name: 'ann' }]);
      await expect(page.getByText('Ann is already on the list.')).toBeVisible();
      await expectAccessible(page, 'errors');
      await page.getByRole('button', { name: 'Remove Ben' }).click();
      await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
      await expectAccessible(page, 'undo');
    });

    test('Send: list, copy fallback, sent, and confirmation', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: undefined });
      });
      await openSetup(page);
      await addPeople(page, PEOPLE);
      await shuffle(page);
      await expectAccessible(page, 'list');
      await page.getByRole('button', { name: 'Send to Ann' }).click();
      await expect(page.getByLabel(/Copy didn't work/)).toBeVisible();
      await expectAccessible(page, 'copy fallback');
      await page.getByRole('button', { name: 'Mark as sent' }).click();
      await page.getByRole('button', { name: 'New draw' }).click();
      await expect(page.getByText(/This clears every name/)).toBeVisible();
      await expectAccessible(page, 'sent and confirming');
    });

    test('Greeting and reveal', async ({ page }) => {
      await page.goto(`/r#${await makeTicket()}`);
      await expect(page.getByRole('button', { name: 'Reveal my match' })).toBeVisible();
      await expectAccessible(page, 'greeting');
      await reveal(page, 'Ann');
      await expectAccessible(page, 'reveal');
    });

    test('Paste: bad link, then an error', async ({ page }) => {
      await page.goto('/r#garbage');
      await expect(page.getByText("Your link didn't open properly.")).toBeVisible();
      await expectAccessible(page, 'bad link');
      await page.getByLabel('Your message').fill('nope');
      await page.getByRole('button', { name: 'Open my ticket' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectAccessible(page, 'error');
    });

    test('Browser without encryption support', async ({ page }) => {
      await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
      await page.goto(`/r#${await makeTicket()}`);
      await expect(page.getByText(/This browser can't open Secret Santa tickets/)).toBeVisible();
      await expectAccessible(page, 'unsupported');
    });
  });
}
