import { defineConfig, devices } from '@playwright/test'

// Screenshot harness for the /preview design page (see e2e/README.md).
const PORT = 5199

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  timeout: 60_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
  },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}/preview`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
