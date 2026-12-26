import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import online from "./online.config.json";
import site from "./site.config.json";

/** The published pages tell the browser what they may load: only their own files, and only the game's own server may be
 *  talked to. Code from anywhere else, or slipped into the page as text, does not run. (GitHub Pages can't send headers,
 *  so the rules travel inside the page. Not in development: Vite's live reload needs more freedom.) */
const lockdown = (): Plugin => ({
  name: "lockdown",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (_html, { filename }) => {
      const game = /index\.html$/.test(filename);
      const rules = game
        ? ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", `connect-src 'self' ${online.url}`, "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'self'"]
        : ["default-src 'none'", "style-src 'unsafe-inline'", "img-src 'self'", "base-uri 'none'", "form-action 'none'"];
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: rules.join("; ") }, injectTo: "head-prepend" }];
    },
  },
});

/** The game's public address, in one place (site.config.json), and a stamp that says which commit a site was built from:
 *  the live check waits for it, because the host builds the site on its own time. */
const commit = process.env.GITHUB_SHA ?? process.env.COMMIT_REF ?? process.env.CF_PAGES_COMMIT_SHA ?? "local";
const address = (): Plugin => ({
  name: "address",
  transformIndexHtml: (html) => html.replaceAll("%ADDRESS%", site.address),
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.txt", source: commit });
  },
});

// On a host of its own (Netlify, Cloudflare) the game sits at the root; at the address in site.config.json, wherever that says.
const ownHost = Boolean(process.env.NETLIFY || process.env.CF_PAGES);
export default defineConfig({
  base: ownHost ? "/" : new URL(site.address).pathname,
  plugins: [address(), lockdown()],
  // Pages: the game, its privacy page, and swipe.html, which forwards old prototype links to the game.
  build: { rollupOptions: { input: { main: "index.html", privacy: "privacy.html", swipe: "swipe.html" } } },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
