// Renders every PNG icon, favicon.svg and the link preview from assets-src/.
// Uses Playwright's Chromium (already a dev dependency), so no image library is needed.
// Needs a network connection: the link preview uses the site's Google Fonts.
// Run: npm run icons   (first time: npx playwright install chromium)
/* global document -- used inside page.evaluate, which runs in the browser */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const FONTS = 'https://fonts.googleapis.com/css2?family=Inter&family=Young+Serif';
/** Keeps the art inside the maskable safe zone: a centred circle 80% of the icon's width. */
const MASKABLE_SCALE = 0.8;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconSvg = await readFile(resolve(root, 'assets-src/icon.svg'), 'utf8');
const ogTemplate = await readFile(resolve(root, 'assets-src/og-image.svg'), 'utf8');

/** String.replace that fails loudly, so an edited SVG can't quietly render wrong. */
function swap(text, from, to) {
  if (!text.includes(from)) throw new Error(`Expected to find ${from}`);
  return text.replace(from, () => to);
}

const art = iconSvg.match(/<g id="art"[\s\S]*<\/g>/)?.[0];
if (!art) throw new Error('assets-src/icon.svg has no <g id="art"> group');

const offset = (512 * (1 - MASKABLE_SCALE)) / 2;
const maskableSvg = swap(
  iconSvg,
  art,
  `<g transform="translate(${offset} ${offset}) scale(${MASKABLE_SCALE})">${art}</g>`,
);
const faviconSvg = swap(iconSvg, 'rx="0"', 'rx="112"');
const ogSvg = swap(ogTemplate, '<!-- ICON_ART -->', art);

const outputs = [
  // Rounded corners, so this is the only PNG with transparency.
  { file: 'public/favicon-32.png', svg: faviconSvg, width: 32, height: 32, transparent: true },
  { file: 'public/apple-touch-icon.png', svg: iconSvg, width: 180, height: 180 },
  { file: 'public/icons/icon-192.png', svg: iconSvg, width: 192, height: 192 },
  { file: 'public/icons/icon-512.png', svg: iconSvg, width: 512, height: 512 },
  { file: 'public/icons/icon-maskable-512.png', svg: maskableSvg, width: 512, height: 512 },
  { file: 'public/og-image.png', svg: ogSvg, width: 1200, height: 630 },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { file, svg, width, height, transparent = false } of outputs) {
    await page.setViewportSize({ width, height });
    const sized = svg.replace(/width="\d+" height="\d+"/, `width="${width}" height="${height}"`);
    const fonts = svg.includes('<text') ? `<link rel="stylesheet" href="${FONTS}">` : '';
    await page.setContent(
      `<!doctype html><html><head>${fonts}</head><body style="margin:0">${sized}</body></html>`,
    );
    if (fonts) {
      const loaded = await page.evaluate(async () => {
        const faces = await Promise.all(
          ['40px "Young Serif"', '40px "Inter"'].map((font) => document.fonts.load(font)),
        );
        return faces.every((face) => face.length > 0);
      });
      if (!loaded) throw new Error(`Google Fonts did not load, so ${file} was not written`);
    }
    const out = resolve(root, file);
    await mkdir(dirname(out), { recursive: true });
    await page.screenshot({
      path: out,
      clip: { x: 0, y: 0, width, height },
      omitBackground: transparent,
    });
    console.log(`wrote ${file} (${width}x${height})`);
  }
} finally {
  await browser.close();
}

await writeFile(resolve(root, 'public/favicon.svg'), faviconSvg);
console.log('wrote public/favicon.svg');
