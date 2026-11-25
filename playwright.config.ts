import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests: two (or more) real browser users against a running app and your Supabase
 * project. Each run creates anonymous users and a room (the test closes the room at the end).
 *
 *   npm run test:e2e                                         # starts `npm run dev` if needed
 *   PLAYWRIGHT_BASE_URL=http://localhost:3001 npm run test:e2e   # use a server that's already running
 *
 * Uses your installed Google Chrome (channel "chrome"), so no browser download is needed. To use
 * Playwright's own Chromium instead: `npx playwright install chromium` and set PLAYWRIGHT_CHANNEL="".
 */
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const channel = process.env.PLAYWRIGHT_CHANNEL ?? "chrome";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // Tests share one Supabase project and create rooms; keep them serial.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    ...(channel ? { channel } : {}),
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : { command: "npm run dev", url: baseURL, reuseExistingServer: true, timeout: 120_000 },
});
