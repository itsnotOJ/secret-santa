import { defineConfig, devices } from '@playwright/test';
import type { TestOptions } from './e2e/fixtures.ts';

// A smoke test of the deployed site. Not part of CI. Run: LIVE_URL=https://... npm run test:live
const url = process.env.LIVE_URL;
if (!url) throw new Error('Set LIVE_URL to the address of the live site, e.g. https://example.com');

export default defineConfig<TestOptions>({
  testDir: './e2e',
  grep: /@live/,
  workers: 1,
  retries: 1, // the network can drop a request; a retried test is reported as flaky
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { baseURL: new URL(url).origin, realFonts: true, trace: 'off' },
  projects: [
    { name: 'iphone-13', use: { ...devices['iPhone 13'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
  ],
});
