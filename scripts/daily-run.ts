/** Prints a valid run of today's Daily (for scripts/live-check.mjs) as GitHub Actions variables. */
import { canSwipe, DIRS, swipe, type Dir } from "../src/engine/swipe";
import { dailyNumber, dateOfDaily, startDaily } from "../src/engine/swipe-daily";
import { encodeSwipes } from "../src/engine/verify";

const day = dailyNumber(new Date());
let s = startDaily(dateOfDaily(day));
const dirs: Dir[] = [];
while (!s.over) {
  const d = DIRS.map((_, i) => DIRS[(i + dirs.length) % 4]).find((x) => canSwipe(s, x))!;
  s = swipe(s, d)!.state;
  dirs.push(d);
}
console.log(`DAILY_DAY=${day}\nDAILY_SWIPES=${encodeSwipes(dirs)}\nDAILY_SCORE=${s.score}`);
