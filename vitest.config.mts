import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Unit tests only; tests/db needs a running database (see vitest.db.config.ts).
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/db/**", "node_modules/**"],
    environment: "node",
  },
});
