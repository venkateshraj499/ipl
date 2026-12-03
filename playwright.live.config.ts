import { defineConfig } from "@playwright/test";

// The real app, server and database, in the game_test schema. Needs TEST_DATABASE_URL in .env.local.
process.loadEnvFile(".env.local");
const url = process.env.TEST_DATABASE_URL ?? "";
if (!url.includes("game_tester")) throw new Error("TEST_DATABASE_URL must use the game_tester login");

export default defineConfig({
  testDir: "tests/live",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: "./tests/live/reset.mjs",
  use: { baseURL: "http://localhost:3200" },
  webServer: {
    command: "npm run build && npm run start -- -p 3200",
    url: "http://localhost:3200",
    reuseExistingServer: false,
    timeout: 180_000,
    env: { NEXT_PUBLIC_BACKEND: "live", DATABASE_URL: url },
  },
});
