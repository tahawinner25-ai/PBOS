import { defineConfig, devices } from '@playwright/test';

// BASE_URL is the deployed site to test, for example https://pbos-app-green.vercel.app (no trailing slash).
const baseURL = (process.env.BASE_URL ?? '').replace(/\/$/, '');
if (!baseURL) throw new Error('Set BASE_URL to the deployed PBOS address.');

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  retries: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, screenshot: 'on', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
