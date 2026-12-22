import { defineConfig } from '@playwright/test';

/** Run through `npm run test:e2e` or `npm run screenshots`: e2e/run.mjs builds the app and starts the emulators first. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  globalSetup: './e2e/reset.ts',
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5002',
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'America/Toronto',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', testMatch: '*.spec.ts' },
    { name: 'screenshots', testMatch: 'screenshots.ts', use: { deviceScaleFactor: 2 } },
  ],
});
