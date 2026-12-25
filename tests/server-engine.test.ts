import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The server checks runs with a copy of the engine (supabase/functions/game/engine). It must match the game's.
// If this fails: run `node scripts/sync-server-engine.mjs` and commit the copies.
describe("server engine copy", () => {
  for (const f of ["rng.ts", "swipe.ts", "swipe-daily.ts", "verify.ts", "progress.ts", "accounts.ts"]) {
    it(`${f} matches src/engine`, () => {
      const src = readFileSync(`src/engine/${f}`, "utf8").replace(/from "(\.\/[a-z-]+)"/g, 'from "$1.ts"');
      const copy = readFileSync(`supabase/functions/game/engine/${f}`, "utf8").split("\n").slice(1).join("\n");
      expect(copy).toBe(src);
    });
  }
});
