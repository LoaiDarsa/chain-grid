// Copies the pure game engine into the server function's folder, so the server checks runs with exactly the game's
// rules. Deno needs file extensions on imports, so "./swipe" becomes "./swipe.ts". Run before deploying the function.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const FILES = ["rng.ts", "swipe.ts", "swipe-daily.ts", "verify.ts", "progress.ts", "accounts.ts"];
const out = new URL("../supabase/functions/game/engine/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const f of FILES) {
  const src = readFileSync(new URL(`../src/engine/${f}`, import.meta.url), "utf8");
  const fixed = src.replace(/from "(\.\/[a-z-]+)"/g, 'from "$1.ts"');
  writeFileSync(new URL(f, out), `// Copied from src/engine/${f} by scripts/sync-server-engine.mjs. Do not edit here.\n${fixed}`);
}
console.log(`copied ${FILES.length} engine files to supabase/functions/game/engine/`);
