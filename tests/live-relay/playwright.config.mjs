import { defineConfig } from "@playwright/test";

// Journeys against a real relay. To run them locally:
//
//   docker compose -f .github/live-relay/compose.yml up -d --wait
//   docker compose -f .github/live-relay/compose.yml cp \
//     caddy:/data/caddy/pki/authorities/local/root.crt live-relay-ca.crt
//   BUZZ_E2E_RELAY_URL=https://localhost:3443 \
//   NODE_EXTRA_CA_CERTS=live-relay-ca.crt pnpm test:live-relay
//
// One worker and no retries, so a flaky journey fails where everyone sees it.
if (!process.env.BUZZ_E2E_RELAY_URL)
  throw new Error("Set BUZZ_E2E_RELAY_URL to the live relay's https origin.");

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  outputDir: "../../test-results/live-relay",
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    browserName: "chromium",
    headless: true,
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
