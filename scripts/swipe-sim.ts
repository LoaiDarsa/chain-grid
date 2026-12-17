/**
 * Swipe & Chain balance check: a casual bot plays many games per rule set.
 * Reports game length (swipes), how often a swipe merges or chains, and the biggest tile reached.
 * Run: npx tsx scripts/swipe-sim.ts
 */
import { nextRandom } from "../src/engine/rng";
import { DIRS, newSwipeGame, swipe, type SwipeRules, type SwipeState } from "../src/engine/swipe";

function empties(s: SwipeState) { return s.cells.filter((c) => !c).length; }

function play(rules: SwipeRules, seed: number, care: number) {
  let s = newSwipeGame(seed, rules);
  let rng = seed ^ 0x9e3779b9;
  let merges = 0, chainSwipes = 0, longest = 0;
  while (!s.over && s.moves < 3000) {
    let best = -Infinity, pick: ReturnType<typeof swipe> = null;
    for (const d of DIRS) {
      const r = swipe(s, d);
      if (!r) continue;
      const n = rules.size;
      const corner = [0, n - 1, n * (n - 1), n * n - 1].some((i) => r.state.cells[i]?.v === r.state.top) ? 1 : 0;
      let u: number; [u, rng] = nextRandom(rng);
      const v = r.points + care * (12 * empties(r.state) + 20 * corner) + 40 * u;
      if (v > best) { best = v; pick = r; }
    }
    if (!pick) break;
    if (pick.merges.length) merges++;
    if (pick.chains.length) chainSwipes++;
    longest = Math.max(longest, pick.chains.length);
    s = pick.state;
  }
  return { moves: s.moves, top: s.top, merges, chainSwipes, longest, score: s.score };
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const variants: [string, SwipeRules][] = [
  ["4x4 bag 6/4/2 chains", { size: 4, bag: [6, 4, 2], start: 3, chains: true }],
  ["4x4 bag 6/4/2 no chains", { size: 4, bag: [6, 4, 2], start: 3, chains: false }],
  ["4x4 bag 8/4 chains", { size: 4, bag: [8, 4], start: 3, chains: true }],
  ["4x4 bag 4/4/4 chains", { size: 4, bag: [4, 4, 4], start: 3, chains: true }],
  ["5x5 bag 6/4/2 chains", { size: 5, bag: [6, 4, 2], start: 4, chains: true }],
  ["5x5 bag 4/4/4 chains", { size: 5, bag: [4, 4, 4], start: 4, chains: true }],
];
for (const care of [0.3, 1]) {
  console.log(care === 1 ? "\n careful player" : "\n casual player");
  for (const [name, rules] of variants) {
    const g = Array.from({ length: 200 }, (_, i) => play(rules, 1000 + i, care));
    const mv = g.map((x) => x.moves);
    const mergeRate = g.reduce((a, x) => a + x.merges, 0) / g.reduce((a, x) => a + x.moves, 0);
    const chainRate = g.reduce((a, x) => a + x.chainSwipes, 0) / g.reduce((a, x) => a + x.moves, 0);
    const tops = g.map((x) => x.top);
    console.log(`${name.padEnd(26)} swipes median ${String(median(mv)).padStart(4)}  merge ${(mergeRate * 100).toFixed(0)}%  chain ${(chainRate * 100).toFixed(0)}%  top tile median ${median(tops)} (max ${Math.max(...tops)})  longest chain ${Math.max(...g.map((x) => x.longest))}`);
  }
}
