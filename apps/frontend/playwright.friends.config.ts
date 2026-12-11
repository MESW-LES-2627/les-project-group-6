import { defineConfig, devices } from '@playwright/test';

/** F-SOC-01: deterministic browser checks for the friends list, without a backend or shared account. */
export default defineConfig({
  testDir: './e2e',
  testMatch: /friends\.spec\.ts/,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4177', trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command:
      'corepack pnpm build-only --outDir dist-ssr/friends && corepack pnpm preview --outDir dist-ssr/friends --port 4177 --strictPort',
    env: {
      VITE_SUPABASE_URL: 'https://friends.test.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
      VITE_API_BASE_URL: '/api',
    },
    url: 'http://localhost:4177',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
