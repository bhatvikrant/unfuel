import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end checks, against `bun run dev:all` (the app on :5173 with a local Convex backend that
 * has E2E_AUTH=1; see README, "Test"). Each test signs up an account of its own. The browser's clock
 * is in India whatever the machine's is: a new account's currency starts from where its device is
 * (src/lib/firstCurrency.ts), and the tests type and read rupees.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    timezoneId: "Asia/Kolkata",
    // The machine's own graphics chip. The test browser otherwise draws the vehicle models in software,
    // where several at once starve each other until a click times out, and no frame time means anything.
    // shortcut: Metal is a Mac's way to the chip, and these run on one; name another machine's here when they run elsewhere.
    channel: "chromium",
    launchOptions: { args: ["--enable-gpu", "--use-angle=metal"] },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } }],
});
