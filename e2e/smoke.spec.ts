import { expect, test } from '@playwright/test';
import { encodeTicket } from '../src/lib/ticket.ts';

// Smoke tests: pages load, and the participant link works end to end in a real browser.

test('organiser page loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Secret Santa');
});

test('reveal route loads directly (SPA rewrite) and keeps a bad hash', async ({ page }) => {
  await page.goto('/r#abc');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your Secret Santa');
  await expect(page.getByText("Your link didn't open properly.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#abc');
});

test('a real link greets, reveals, hides, and survives a reload', async ({ page }) => {
  const encoded = await encodeTicket({
    v: 1,
    from: 'Ann',
    to: 'Ben',
    hints: 'Likes jazz',
    group: 'Office 2026',
  });
  if (!encoded.ok) throw new Error('encode failed');
  await page.goto(`/r#${encoded.ticket}`);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Ann');
  await expect(page.getByText('Ben')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reveal my match' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ben');
  await expect(page.getByText('Likes jazz')).toBeVisible();

  // Retried: taps straight after the reveal are ignored as a double-tap.
  await expect(async () => {
    await page.getByRole('button', { name: 'Hide it' }).click({ timeout: 500 });
    await expect(page.getByText('Ben')).toHaveCount(0, { timeout: 200 });
  }).toPass();

  // Back must never bring the match up without a tap.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Reveal my match' }).click();
  await page.getByRole('link', { name: 'Run your own Secret Santa' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Secret Santa');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Ann');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Ann');
  expect(new URL(page.url()).hash).toBe(`#${encoded.ticket}`);
});
