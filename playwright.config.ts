import { defineConfig } from '@playwright/test'

// Two origins: the app on 5291, and on 5292 the "has moved" page of the old address (vite.moved.config.ts),
// pointing at 5291, for the hand-over test (e2e/connect.spec.ts). localStorage is per origin, as between
// github.io and pages.dev.
export const MOVED_ORIGIN = 'http://localhost:5292'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 5 * 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5291',
    channel: 'chrome', // the locally installed Chrome; no browser download
    viewport: { width: 390, height: 844 }, // phone-sized
  },
  webServer: [
    {
      command: 'npx vite --port 5291 --strictPort',
      url: 'http://localhost:5291',
      reuseExistingServer: false,
    },
    {
      command: 'npx vite --config vite.moved.config.ts --port 5292 --strictPort',
      url: `${MOVED_ORIGIN}/`,
      reuseExistingServer: false,
      env: { MOVED_TO: 'http://localhost:5291/' },
    },
  ],
})
