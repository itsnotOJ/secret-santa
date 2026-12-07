import { devices, expect, test, type APIRequestContext } from '@playwright/test';

// What "Add to Home Screen" and link previews read. Chromium stands in for both phones here, so
// this covers the files and tags, not how iOS or Android draws them.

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

for (const name of ['iPhone 14', 'Pixel 7'] as const) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices[name];

  test.describe(name, () => {
    test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`theme colour matches the ${colorScheme} page, which fits the screen`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto('/');
        const background = await page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        );
        await expect(
          page.locator(`meta[name="theme-color"][media*="${colorScheme}"]`),
        ).toHaveAttribute('content', hex(background));
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBe(0);
      });
    }
  });
}

test('manifest has the page colours and icons of the stated size', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href ?? '')).json();
  const background = hex(
    await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
  );
  expect(manifest).toMatchObject({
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
