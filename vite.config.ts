import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Absolute site URL for Open Graph tags (scrapers need absolute image URLs).
 * SITE_URL wins; otherwise Vercel's production domain; otherwise relative.
 */
function siteUrl(): string {
  const explicit = process.env.SITE_URL;
  if (explicit) return explicit.replace(/\/$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return '';
}

function htmlSiteUrl(): Plugin {
  return {
    name: 'html-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', siteUrl()),
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), htmlSiteUrl()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
