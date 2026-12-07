import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { resolveSiteUrl } from './src/lib/site-url.ts';

function htmlSiteUrl(url: string): Plugin {
  return {
    name: 'html-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url),
  };
}

/**
 * Writes r.html, which vercel.json serves at /r: the same page without the tags that name "/" as
 * its address. Apps that follow those tags would otherwise open the home page, without the ticket.
 */
function revealHtml(): Plugin {
  return {
    name: 'reveal-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('index.html is missing from the build');
      const source = String(page.source)
        .replace(/\s*<link rel="canonical"[^>]*>/, '')
        .replace(/\s*<meta property="og:url"[^>]*>/, '');
      if (/canonical|og:url/.test(source)) throw new Error('r.html still names another address');
      this.emitFile({ type: 'asset', fileName: 'r.html', source });
    },
  };
}

/** The headers vercel.json sets on every page, so local previews and e2e tests run under them. */
function siteHeaders(): Record<string, string> {
  const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const everyPage = headers.find((rule) => rule.source === '/(.*)');
  if (!everyPage) throw new Error('vercel.json has no headers for every page');
  return Object.fromEntries(everyPage.headers.map(({ key, value }) => [key, value]));
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // '' prefix: read VITE_SITE_URL from .env files as well as the real environment.
  const site = resolveSiteUrl(loadEnv(mode, process.cwd(), ''));
  if (!site.ok) {
    // Only builds fail; dev server and tests keep running with relative URLs.
    if (command === 'build') throw new Error(site.error);
    console.warn(`[site-url] ${site.error}`);
  }
  const url = site.ok ? site.url : '';

  return {
    plugins: [react(), htmlSiteUrl(url), revealHtml()],
    preview: { headers: siteHeaders() },
    define: { __SITE_URL__: JSON.stringify(url) },
    test: {
      environment: 'node',
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
