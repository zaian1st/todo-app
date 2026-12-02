import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// E2E runs against the PRODUCTION build (CSP + Trusted Types are only there).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env['CI'] ? 2 : 4, // vite preview refused connections under 16+ workers locally
  forbidOnly: !!process.env['CI'],
  // 1 retry: Firefox occasionally resolves localhost to 127.0.0.1 while vite binds only ::1 on Windows
  retries: 1,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
