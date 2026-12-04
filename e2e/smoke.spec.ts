import { expect, test } from '@playwright/test';

// Smoke tests for the stub pages. Real flows are tested once the UI exists.

test('organiser page loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Secret Santa');
});

test('reveal route loads directly (SPA rewrite) and keeps the hash', async ({ page }) => {
  await page.goto('/r#abc');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Secret Santa');
  expect(new URL(page.url()).hash).toBe('#abc');
});

test('home-screen metadata is present', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.short_name).toBe('Secret Santa');
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).status()).toBe(200);
  }
  expect((await request.get('/apple-touch-icon.png')).status()).toBe(200);
  expect((await request.get('/og-image.png')).status()).toBe(200);
});
