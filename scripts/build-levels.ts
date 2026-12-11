/**
 * Builds Journey levels 1..BUILT_LEVELS into src/engine/levels.json.
 * Levels are a pure function of their number; this just does the slow search
 * once, at build time, so players never wait. Run: npm run levels [from] [to]
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BUILT_LEVELS, generateLevel, levelSpec } from "../src/engine/journey";
import { puzzleMove, startPuzzle, type Puzzle } from "../src/engine/puzzle";

const file = new URL("../src/engine/levels.json", import.meta.url);
const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? BUILT_LEVELS);
const levels: Puzzle[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const t0 = performance.now();
const misses: string[] = [];
for (let L = from; L <= to; L++) {
  const p = generateLevel(L);
  let st = startPuzzle(p);
  for (const c of p.solution) st = puzzleMove(st, c)!.state;
  if (!st.solved) throw new Error(`level ${L}: solution doesn't solve it`);
  const [lo, hi] = levelSpec(L).par;
  if (p.par < lo || p.par > hi) misses.push(`${L} (par ${p.par}, wanted ${lo}-${hi})`);
  levels[L - 1] = p;
  if (L % 10 === 0) {
    writeFileSync(file, JSON.stringify(levels));
    console.log(`built ${L} levels, ${Math.round((performance.now() - t0) / 1000)}s`);
  }
}
writeFileSync(file, JSON.stringify(levels));
console.log(`done: ${to - from + 1} levels in ${Math.round((performance.now() - t0) / 1000)}s; outside band: ${misses.join(", ") || "none"}`);
