import { expect, test } from './fixtures.ts';
import vercel from '../vercel.json' with { type: 'json' };

// What only the deployed site can show: Vercel's rewrites, headers and the built-in site address.

for (const [path, type] of [
  ['/', 'text/html'],
  ['/r', 'text/html'],
  ['/manifest.webmanifest', 'application/manifest+json'],
  ['/favicon.svg', 'image/svg+xml'],
  ['/favicon-32.png', 'image/png'],
  ['/apple-touch-icon.png', 'image/png'],
  ['/icons/icon-192.png', 'image/png'],
  ['/icons/icon-512.png', 'image/png'],
  ['/icons/icon-maskable-512.png', 'image/png'],
  ['/og-image.png', 'image/png'],
] as const) {
  test(
    `${path} is served as ${type} with the security headers`,
    { tag: '@live' },
    async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain(type);
      for (const { key, value } of vercel.headers[0]?.headers ?? []) {
        expect(response.headers()[key.toLowerCase()], key).toBe(value);
      }
    },
  );
}

test(
  'the page names its own address, but /r names none',
  { tag: '@live' },
  async ({ request, baseURL }) => {
    const home = await (await request.get('/')).text();
    expect(home).toContain(`<link rel="canonical" href="${baseURL}/" />`);
    expect(home).toContain(`<meta property="og:url" content="${baseURL}/" />`);
    const reveal = await (await request.get('/r')).text();
    expect(reveal).not.toMatch(/canonical|og:url/);
    for (const html of [home, reveal]) {
      expect(html).toContain(`<meta property="og:image" content="${baseURL}/og-image.png" />`);
    }
  },
);

test('hashed files are cached for a year', { tag: '@live' }, async ({ request }) => {
  const html = await (await request.get('/')).text();
  const files = html.match(/\/assets\/[^"]+/g) ?? [];
  expect(files.length).toBeGreaterThan(1);
  for (const file of files) {
    const headers = (await request.get(file)).headers();
    expect(headers['cache-control'], file).toBe('public, max-age=31536000, immutable');
  }
});
