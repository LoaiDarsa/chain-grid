import { defineConfig } from "vitest/config";

// Served from https://loaidarsa.github.io/chain-grid/ so assets need this base path.
export default defineConfig({
  base: "/chain-grid/",
  // Pages: the main game (Swipe & Chain, since Dec 17), the classic tap-to-place modes, and swipe.html,
  // which forwards old prototype links to the main game.
  build: { rollupOptions: { input: { main: "index.html", classic: "classic.html", swipe: "swipe.html" } } },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
