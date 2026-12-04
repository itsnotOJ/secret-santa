// Renders every PNG icon (and favicon.svg) from assets-src/icon.svg.
// Uses Playwright's Chromium (already a dev dependency), so no image library is needed.
// Run: npm run icons   (first time: npx playwright install chromium)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconSvg = await readFile(resolve(root, 'assets-src/icon.svg'), 'utf8');
const ogSvg = await readFile(resolve(root, 'assets-src/og-image.svg'), 'utf8');

const outputs = [
  { file: 'public/apple-touch-icon.png', svg: iconSvg, width: 180, height: 180 },
  { file: 'public/icons/icon-192.png', svg: iconSvg, width: 192, height: 192 },
  { file: 'public/icons/icon-512.png', svg: iconSvg, width: 512, height: 512 },
  // The art already sits inside the maskable safe zone on a full-bleed background.
  { file: 'public/icons/icon-maskable-512.png', svg: iconSvg, width: 512, height: 512 },
  { file: 'public/og-image.png', svg: ogSvg, width: 1200, height: 630 },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { file, svg, width, height } of outputs) {
    await page.setViewportSize({ width, height });
    const sized = svg.replace(/width="\d+" height="\d+"/, `width="${width}" height="${height}"`);
    await page.setContent(`<!doctype html><html><body style="margin:0">${sized}</body></html>`);
    const out = resolve(root, file);
    await mkdir(dirname(out), { recursive: true });
    await page.screenshot({ path: out, clip: { x: 0, y: 0, width, height } });
    console.log(`wrote ${file} (${width}x${height})`);
  }
} finally {
  await browser.close();
}

// Favicon: same art with rounded corners.
await writeFile(resolve(root, 'public/favicon.svg'), iconSvg.replace('rx="0"', 'rx="112"'));
console.log('wrote public/favicon.svg');
