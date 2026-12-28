import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', workers: 1, retries: 0, timeout: 60000,
  use: { baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3137', browserName: 'chromium', colorScheme: 'light', reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  reporter: [['list'], ['json', { outputFile: 'docs/verification/browser-tests.json' }]],
});
