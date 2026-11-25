import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Playwright specs (tests/e2e) run with `npm run test:e2e`, not Vitest.
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    // Same "@/…" alias as tsconfig.json.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
