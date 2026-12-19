import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    maxWorkers: 4,
    hookTimeout: 60_000,
    testTimeout: 60_000,
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", "dist", ".output", "e2e"],
  },
});
