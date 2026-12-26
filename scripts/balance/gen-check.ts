/** Makes reference games with the real TypeScript engine for check.c (random swipes and timed drops).
 *  Output, one game per block:  G <ruleset> <seed>  then one line per action: <a> <score> <moves> <over> <16 cells> */
import { writeFileSync } from "node:fs";
import { newSwipeGame, swipe, drop, DIRS, giftWorks, needsGift, useGift, SWIPE_RULES, DAILY_RULES, type SwipeRules } from "../../src/engine/swipe";
import { nextRandom } from "../../src/engine/rng";

export const RULESETS: SwipeRules[] = [
  SWIPE_RULES,
  DAILY_RULES,
  {
    size: 4, bag: [5, 4, 2, 1], start: 3, chains: true, levelMax: 3, rocks: { max: 2 }, gifts: { hammer: 2, bomb: 3 },
    waves: { calm: 10, build: 12, rush: 14, breather: 4, rushPoints: 3, buildFrom: 1800, buildTo: 1100, rushBeat: 900, faster: 0.8, fastest: 450 },
  },
];
const games = Number(process.argv[2] ?? 3000);
let out = "", used = 0;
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
    let a = u < 0.08 && rs !== 1 ? 4 : u < 0.5 ? 1 : u < 0.85 ? 2 : u < 0.93 ? 3 : 0;
    let res;
    let v: number;
    [v, r] = nextRandom(r);
    // now and then, tap a gift that is in hand
    if (v < 0.1 && giftWorks(s, "hammer")) {
      s = useGift(s, "hammer")!.state;
      a = 5;
    } else if (v > 0.98 && giftWorks(s, "bomb")) {
      s = useGift(s, "bomb")!.state;
      a = 6;
    } else if (a === 4) {
      const d = drop(s);
      if (!d) continue;
      s = d.state;
    } else {
      res = swipe(s, DIRS[a]);
      if (!res) continue;
      s = res.state;
    }
    // the lab uses a gift at once when the game is waiting for one
    while (needsGift(s)) s = useGift(s, giftWorks(s, "hammer") ? "hammer" : "bomb")!.state, used++;
    out += `${a} ${s.score} ${s.moves} ${s.over ? 1 : 0} ${s.cells.map((c) => c?.v ?? 0).join(",")} ${s.next}\n`;
  }
}
writeFileSync("/tmp/cg-check.txt", out);
console.log("wrote", games, "games;", used, "saved by a gift");
