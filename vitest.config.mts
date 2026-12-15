import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Playwright specs (tests/e2e) run with `npm run test:e2e`, not Vitest.
    include: ["src/**/*.test.ts", "packages/**/*.test.ts"],
  },
  resolve: {
    // Same aliases as tsconfig.json.
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@pinpoint/core": fileURLToPath(new URL("./packages/core/src", import.meta.url)),
    },
  },
});
