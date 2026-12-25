/** Makes reference games with the real TypeScript engine for check.c (random swipes and timed drops).
 *  Output, one game per block:  G <ruleset> <seed>  then one line per action: <a> <score> <moves> <over> <16 cells> */
import { writeFileSync } from "node:fs";
import { newSwipeGame, swipe, drop, DIRS, SWIPE_RULES, DAILY_RULES, type SwipeRules } from "../../src/engine/swipe";
import { nextRandom } from "../../src/engine/rng";

export const RULESETS: SwipeRules[] = [
  SWIPE_RULES,
  DAILY_RULES,
  {
    size: 4, bag: [5, 4, 2, 1], start: 3, chains: true, levelEvery: 40, levelMax: 3, levelClear: "smash",
    waves: { length: 40, build: 10, rush: 22, breather: 36, rushPoints: 3, buildFrom: 1800, buildTo: 1100, rushBeat: 900, faster: 0.8, fastest: 450 },
  },
];
const games = Number(process.argv[2] ?? 3000);
let out = "";
let r = 12345;
for (let g = 0; g < games; g++) {
  const rs = g % RULESETS.length;
  let u: number;
  [u, r] = nextRandom(r);
  const seed = Math.floor(u * 0xffffffff) >>> 0 || 1;
  let s = newSwipeGame(seed, RULESETS[rs]);
  out += `G ${rs} ${seed} ${s.cells.map((c) => c?.v ?? 0).join(",")} ${s.next}\n`;
  for (let k = 0; k < 600 && !s.over; k++) {
    [u, r] = nextRandom(r);
    // mostly two directions (keeps games long, like a corner player), sometimes the others, sometimes a drop
    const a = u < 0.08 && rs !== 1 ? 4 : u < 0.5 ? 1 : u < 0.85 ? 2 : u < 0.93 ? 3 : 0;
    let res;
    if (a === 4) {
      const d = drop(s);
      if (!d) continue;
      s = d.state;
    } else {
      res = swipe(s, DIRS[a]);
      if (!res) continue;
      s = res.state;
    }
    out += `${a} ${s.score} ${s.moves} ${s.over ? 1 : 0} ${s.cells.map((c) => c?.v ?? 0).join(",")} ${s.next}\n`;
  }
}
writeFileSync("/tmp/cg-check.txt", out);
console.log("wrote", games, "games");
