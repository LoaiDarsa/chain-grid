import { defineConfig } from "vitest/config";

// Served from https://loaidarsa.github.io/chain-grid/ so assets need this base path.
export default defineConfig({
  base: "/chain-grid/",
  // Two pages: the game, and the Swipe & Chain prototype (swipe.html) being tested against it.
  build: { rollupOptions: { input: { main: "index.html", swipe: "swipe.html" } } },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
