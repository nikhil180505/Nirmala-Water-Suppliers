import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (line && !line.startsWith('#') && line.includes('=')) {
      const idx = line.indexOf('=');
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (k && !process.env[k]) process.env[k] = v;
    }
  }
}

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
// Use installed Chrome locally for a visible user browser; CI uses Playwright's
// installed Chromium so it does not depend on a Windows-specific Chrome path.
const browserChannel = process.env.CI ? undefined : 'chrome';
export default defineConfig({
  testDir: './tests',
  testIgnore: ['**/full-workflow.spec.ts', '**/scale-and-concurrency.spec.ts'],
  outputDir: './test-results',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 30_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    browserName: 'chromium',
    headless: Boolean(process.env.CI),
    channel: browserChannel,
    launchOptions: {
      slowMo: 200,
      args: ['--start-maximized', '--window-position=0,0', '--new-window'],
    },
    ignoreHTTPSErrors: true,
    // Manual admin authentication must never be recorded in test artifacts.
    screenshot: process.env.E2E_MANUAL_ADMIN ? 'off' : 'only-on-failure',
    trace: process.env.E2E_MANUAL_ADMIN ? 'off' : 'retain-on-failure',
    video: process.env.E2E_MANUAL_ADMIN ? 'off' : 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 25_000,
  },
  projects: [
    {
      name: 'chrome',
      use: {
        browserName: 'chromium',
        headless: Boolean(process.env.CI),
        channel: browserChannel,
        launchOptions: {
          slowMo: process.env.CI ? 0 : 200,
          ...(process.env.CI ? {} : { args: ['--start-maximized', '--window-position=0,0', '--new-window'] }),
        },
      },
    },
  ],
});
