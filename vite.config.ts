import { defineConfig } from "vitest/config";

// Served from https://loaidarsa.github.io/chain-grid/ so assets need this base path.
export default defineConfig({
  base: "/chain-grid/",
  // Pages: the game, its privacy page, and swipe.html, which forwards old prototype links to the game.
  build: { rollupOptions: { input: { main: "index.html", privacy: "privacy.html", swipe: "swipe.html" } } },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
