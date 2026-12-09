import { defineConfig } from "vitest/config";

// Served from https://loaidarsa.github.io/chain-grid/ so assets need this base path.
export default defineConfig({
  base: "/chain-grid/",
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
