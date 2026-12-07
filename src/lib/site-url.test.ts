import { describe, expect, it } from 'vitest';
import { resolveSiteUrl } from './site-url.ts';

describe('resolveSiteUrl', () => {
  it('uses VITE_SITE_URL, trimming one trailing slash', () => {
    expect(resolveSiteUrl({ VITE_SITE_URL: 'https://santa.example/' })).toEqual({
      ok: true,
      url: 'https://santa.example',
    });
    expect(resolveSiteUrl({ VITE_SITE_URL: 'http://localhost:4173' })).toEqual({
      ok: true,
      url: 'http://localhost:4173',
    });
  });

  it('prefers VITE_SITE_URL over the Vercel domain', () => {
    expect(
      resolveSiteUrl({
        VITE_SITE_URL: 'https://a.example',
        VERCEL_PROJECT_PRODUCTION_URL: 'b.app',
      }),
    ).toEqual({ ok: true, url: 'https://a.example' });
  });

  it("adds https:// to Vercel's production domain", () => {
    expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'secretsanta.vercel.app' })).toEqual({
      ok: true,
      url: 'https://secretsanta.vercel.app',
    });
  });

  it('is empty when nothing is configured', () => {
    expect(resolveSiteUrl({})).toEqual({ ok: true, url: '' });
    expect(resolveSiteUrl({ VITE_SITE_URL: '' })).toEqual({ ok: true, url: '' });
  });

  it.each([
    'santa.example',
    'ftp://santa.example',
    'https://santa.example/santa',
    'https://santa.example?x=1',
    'https://santa.example#a',
    'https://santa.example ',
    ' https://santa.example',
  ])('rejects %j (not a bare http(s) origin)', (value) => {
    const result = resolveSiteUrl({ VITE_SITE_URL: value });
    expect(result.ok).toBe(false);
  });
});
