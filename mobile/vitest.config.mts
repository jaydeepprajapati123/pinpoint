import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
  // Same aliases as tsconfig.json.
  resolve: { alias: { "@": path("./src"), "@pinpoint/core": path("../packages/core/src") } },
});
