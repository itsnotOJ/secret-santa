/**
 * The site's public origin, worked out at build time. Used for Open Graph
 * tags (scrapers need absolute URLs) and for every reveal link, so a draw run
 * from a Vercel preview or a LAN dev server still links to the live site.
 *
 * VITE_SITE_URL wins; otherwise Vercel's production domain; otherwise '' (local
 * builds, where links fall back to the page's own origin).
 */
export type SiteUrlResult = { ok: true; url: string } | { ok: false; error: string };

export interface SiteUrlEnv {
  VITE_SITE_URL?: string | undefined;
  VERCEL_PROJECT_PRODUCTION_URL?: string | undefined;
}

/** Returns the bare origin (scheme + host, no trailing slash) or '' if none is configured. */
export function resolveSiteUrl(env: SiteUrlEnv): SiteUrlResult {
  const explicit = env.VITE_SITE_URL;
  if (explicit !== undefined && explicit !== '') {
    return bareOrigin(explicit)
      ? { ok: true, url: explicit.replace(/\/$/, '') }
      : {
          ok: false,
          error: `VITE_SITE_URL must be a bare origin like https://example.com (no path, query, hash or spaces); got "${explicit}"`,
        };
  }
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return { ok: true, url: `https://${vercel}` };
  return { ok: true, url: '' };
}

function bareOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.origin === value.replace(/\/$/, '')
    );
  } catch {
    return false;
  }
}
