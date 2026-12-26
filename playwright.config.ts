import { defineConfig, devices } from '@playwright/test';

/** Chromium-only: SwiftShader gives the 3D table a GPU on headless runners. WebKit has its own, so it gets none of this. */
const launch = { executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };

const pages = 'http://localhost:4173/poker-dojo/';

export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, expect: { timeout: 20_000 }, workers: 1, retries: process.env.CI ? 1 : 0, reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', baseURL: pages, launchOptions: launch }, testIgnore: /(server|sanity)\.spec/ },
    // The same phone screen in Safari's own engine, which is what an iPhone actually runs.
    { name: 'phone-webkit', use: { ...devices['iPhone 13'], baseURL: pages }, testIgnore: /(server|sanity)\.spec/ },
    { name: 'sanity', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', baseURL: pages, launchOptions: launch }, testMatch: /sanity\.spec/ },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, baseURL: pages, launchOptions: launch }, testMatch: /(game|look|style|casino|real|family|french)\.spec/ },
    { name: 'server', use: { viewport: { width: 1280, height: 800 }, baseURL: 'http://localhost:3100/', launchOptions: launch }, testMatch: /server\.spec/ },
  ],
  webServer: [
    { command: 'npx tsx scripts/serve-pages.ts', url: pages, env: { DIST: 'dist-e2e' }, reuseExistingServer: !process.env.CI },
    { command: 'npx tsx tests/e2e/test-server.ts', url: 'http://localhost:3100/', reuseExistingServer: !process.env.CI },
  ],
});
