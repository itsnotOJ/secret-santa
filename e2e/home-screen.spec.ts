import type { APIRequestContext } from '@playwright/test';
import { expect, openSetup, test } from './fixtures.ts';

// What "Add to Home Screen" and link previews read: the files and tags, not how a phone draws them.

/** Width, height and alpha channel, read from the PNG's header. */
async function pngInfo(request: APIRequestContext, path: string) {
  const response = await request.get(path);
  expect(response.headers()['content-type'], path).toContain('image/png');
  const body = await response.body();
  const colourType = body.readUInt8(25);
  return {
    size: `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`,
    alpha: colourType === 4 || colourType === 6,
  };
}

/** Computed page background as #rrggbb. */
function hex(rgb: string): string {
  const parts = rgb.match(/\d+/g) ?? [];
  return '#' + parts.map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`theme colour matches the ${colorScheme} page`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openSetup(page);
    const background = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    await expect(page.locator(`meta[name="theme-color"][media*="${colorScheme}"]`)).toHaveAttribute(
      'content',
      hex(background),
    );
  });
}

test('manifest has the page colours and icons of the stated size', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openSetup(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href ?? '')).json();
  const background = hex(
    await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
  );
  expect(manifest).toMatchObject({
    name: 'Secret Santa',
    short_name: 'Secret Santa',
    display: 'standalone',
    start_url: '/',
    theme_color: background,
    background_color: background,
  });
  const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
  expect(icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  for (const icon of icons) {
    expect(await pngInfo(request, icon.src), icon.src).toEqual({ size: icon.sizes, alpha: false });
  }
});

test('only the home page names an address, so chat apps keep the ticket in a link', async ({
  request,
}) => {
  const tags = /rel="canonical"|property="og:url"/g;
  expect((await (await request.get('/')).text()).match(tags)).toHaveLength(2);
  // vercel.json serves this file at /r; the local preview has no rewrites.
  expect(await (await request.get('/r.html')).text()).not.toMatch(tags);
});

test('link previews and the home-screen app have their tags', async ({ page }) => {
  await page.goto('/');
  for (const [selector, content] of [
    ['meta[property="og:title"]', 'Secret Santa'],
    ['meta[property="og:description"]', /Tap to see who you're buying for/],
    ['meta[property="og:image"]', /\/og-image\.png$/],
    ['meta[name="twitter:card"]', 'summary_large_image'],
    ['meta[name="twitter:image"]', /\/og-image\.png$/],
    ['meta[name="apple-mobile-web-app-capable"]', 'yes'],
  ] as const) {
    await expect(page.locator(selector), selector).toHaveAttribute('content', content);
  }
});

test('iOS icon is opaque, and the favicon and link preview are the right size', async ({
  page,
  request,
}) => {
  await page.goto('/');
  // iOS paints transparent areas black.
  const touchIcon = page.locator('link[rel="apple-touch-icon"]');
  expect(await pngInfo(request, (await touchIcon.getAttribute('href')) ?? '')).toEqual({
    size: '180x180',
    alpha: false,
  });
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    'content',
    'Secret Santa',
  );
  expect((await pngInfo(request, '/favicon-32.png')).size).toBe('32x32');
  expect((await request.get('/favicon.svg')).headers()['content-type']).toContain('image/svg+xml');
  expect((await pngInfo(request, '/og-image.png')).size).toBe('1200x630');
});
