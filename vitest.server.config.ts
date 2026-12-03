import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests against a real database, in its own game_test schema. Needs TEST_DATABASE_URL in .env.local.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/server/**/*.test.ts"], fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000 },
});
