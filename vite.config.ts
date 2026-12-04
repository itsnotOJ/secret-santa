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

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // '' prefix: read SITE_URL from .env files as well as the real environment.
  const site = resolveSiteUrl(loadEnv(mode, process.cwd(), ''));
  if (!site.ok) {
    // Only builds fail; dev server and tests keep running with relative URLs.
    if (command === 'build') throw new Error(site.error);
    console.warn(`[site-url] ${site.error}`);
  }
  const url = site.ok ? site.url : '';

  return {
    plugins: [react(), htmlSiteUrl(url)],
    define: { __SITE_URL__: JSON.stringify(url) },
    test: {
      environment: 'node',
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
