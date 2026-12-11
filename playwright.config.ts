import { defineConfig, devices } from '@playwright/test';

const host = '127.0.0.1';
const port = '18171';
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-out/test-results',
  reporter: [
    ['html', { outputFolder: 'e2e-out/playwright-report', open: 'never' }],
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    trace: 'on-first-retry',
    locale: 'zh-CN',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PLAYWRIGHT_CHANNEL,
      },
    },
  ],
  webServer: {
    command: 'pnpm exec max dev',
    env: {
      HOST: host,
      PORT: port,
      BROWSER: 'none',
      MOCK: 'none',
      UMI_ENV: 'dev',
    },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
