import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const isCI = !!process.env.CI;
const preview = `npm run preview -- --port ${PORT} --strictPort`;

export default defineConfig({
  testDir: './e2e',
  testIgnore: 'live.spec.ts', // needs the deployed site: npm run test:live
  fullyParallel: true,
  workers: 2, // more than this starves WebKit on an 8 GB laptop
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure', // the failed try itself, even if a retry passes
  },
  projects: [
    // WebKit: the engine behind Safari and every iPhone browser.
    { name: 'iphone-13', use: { ...devices['iPhone 13'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // CI has just built the site; locally, build first so the tests never see old code.
    command: isCI ? preview : `npm run build && ${preview}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
