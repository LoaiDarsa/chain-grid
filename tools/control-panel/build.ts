/**
 * Rebuilds the Chain Grid control panel page (a private claude.ai artifact) with fresh game data:
 * every level's measured win / 3-star rate (600 simulated tries each), chest cycle, themes, hearts.
 * Run: npx vite-node tools/control-panel/build.ts   → writes tools/control-panel/index.html (then republish it).
 * Loai's saved panel settings live in the artifact's database at config/draft (read with db_get).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { playout } from "../../scripts/difficulty";
import LEVELS from "../../src/engine/levels.json";
import { goalText, type Puzzle } from "../../src/engine/puzzle";
import { labelOf, levelPlan, LEVELS_PER_WORLD, slotOf, TOTAL_LEVELS, worldOf } from "../../src/engine/journey";
import { CHEST_STARS, chestReward, LABEL_WEIGHT, THEMES } from "../../src/engine/chests";
import { MAX_LIVES, REFILL_MS } from "../../src/engine/lives";
import { THEME_PALETTES } from "../../src/ui/boardview";

const N = 600;
const levels = (LEVELS as Puzzle[]).map((p, i) => {
  const L = i + 1;
  let rng = 1234 + L * 7919, win = 0, three = 0;
  for (let k = 0; k < N; k++) {
    const r = playout(p, rng);
    rng = r.rng;
    if (r.won) { win++; if (r.moves <= p.par) three++; }
  }
  const plan = levelPlan(L);
  return {
    L, w: Math.floor((L - 1) / LEVELS_PER_WORLD), slot: slotOf(L), label: labelOf(L), par: p.par, q: p.queue.length,
    size: Math.round(Math.sqrt(p.board.length)), goals: p.goals.map(goalText).join(" + "), kinds: p.goals.map((g) => g.kind),
    win: +(win / N).toFixed(2), three: +(three / N).toFixed(2), target: +plan.target.toFixed(2), target3: +(plan.target3 ?? -1).toFixed(2),
    board: p.board, rocks: p.board.filter((v) => v === -1).length,
  };
});
const data = {
  generated: new Date().toISOString().slice(0, 10),
  levels,
  worlds: Array.from({ length: TOTAL_LEVELS / LEVELS_PER_WORLD }, (_, w) => ({ name: worldOf(w * 10 + 1).name, color: worldOf(w * 10 + 1).color })),
  chest: { stars: CHEST_STARS, weight: LABEL_WEIGHT, cycle: Array.from({ length: 12 }, (_, k) => chestReward(k + 1)) },
  themes: THEMES.map((id) => ({ id, name: THEME_PALETTES[id].name, colors: THEME_PALETTES[id].colors })),
  hearts: { max: MAX_LIVES, refillMin: REFILL_MS / 60000, adGives: 1 },
  analytics: [...readFileSync("src/ui/analytics.ts", "utf8").matchAll(/name: "([a-z_]+)"/g)].map((m) => m[1]),
};
const src = readFileSync(new URL("./panel.src.html", import.meta.url), "utf8");
writeFileSync(new URL("./index.html", import.meta.url), src.replace("/*DATA*/", JSON.stringify(data).replace(/</g, "\\u003c")));
console.log(`control panel rebuilt with ${levels.length} levels`);
