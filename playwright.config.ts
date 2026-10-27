import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // 0 everywhere, even in CI: a retry that passes hides a real flake
  // instead of surfacing it. Keep a trace on the one attempt instead.
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Start the app yourself (`pnpm dev`) before `pnpm test:e2e`; Playwright
  // never launches its own webServer.
})
