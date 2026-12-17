import { describe, expect, it } from "vitest";
import {
  DAILY_SWIPES,
  dailyDone,
  dailyLines,
  dailyNumber,
  dailySeed,
  dailyStars,
  dayStreak,
  replayDaily,
  shareSwipeDaily,
  startDaily,
  swipesLeft,
  tierFor,
} from "../src/engine/swipe-daily";
import { DIRS, swipe, type Dir } from "../src/engine/swipe";

const mon = new Date(2026, 11, 14); // Monday
const sat = new Date(2026, 11, 19); // Saturday

describe("swipe daily", () => {
  it("is the same game for everyone on a date, and a different one the next day", () => {
    const a = startDaily(new Date(2026, 11, 17, 8)), b = startDaily(new Date(2026, 11, 17, 23));
    expect(a).toEqual(b);
    expect(dailySeed(new Date(2026, 11, 18))).not.toBe(dailySeed(new Date(2026, 11, 17)));
    expect(dailyNumber(new Date(2026, 11, 1))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 17))).toBe(17);
  });

  it("star lines depend only on the date, rise 1 → 3, and the weekend is tougher than Monday", () => {
    const l = dailyLines(mon);
    expect(dailyLines(new Date(2026, 11, 14, 22))).toEqual(l);
    expect(l[0]).toBeLessThan(l[1]);
    expect(l[1]).toBeLessThan(l[2]);
    for (const x of l) expect(x % 50).toBe(0);
    expect(tierFor(mon)).toBe(0);
    expect(tierFor(sat)).toBe(2);
  });

  it("stars count the lines reached", () => {
    expect(dailyStars(0, [100, 200, 300])).toBe(0);
    expect(dailyStars(200, [100, 200, 300])).toBe(2);
    expect(dailyStars(999, [100, 200, 300])).toBe(3);
  });

  it("ends after the swipe budget, and a saved run replays to the same state", () => {
    let s = startDaily(mon);
    const dirs: Dir[] = [];
    let k = 0;
    while (!dailyDone(s)) {
      const d = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => swipe(s, x))!;
      s = swipe(s, d)!.state;
      dirs.push(d);
      k++;
    }
    expect(s.over || s.moves === DAILY_SWIPES).toBe(true);
    expect(swipesLeft(s)).toBe(s.over ? DAILY_SWIPES - s.moves : 0);
    const again = replayDaily(mon, [...dirs, "up", "left"]); // extra swipes after the end are ignored
    expect(again.state).toEqual(s);
  });

  it("day streak counts back from today (or yesterday)", () => {
    expect(dayStreak([15, 16, 17], 17)).toBe(3);
    expect(dayStreak([15, 16], 17)).toBe(2);
    expect(dayStreak([14, 16], 17)).toBe(1);
    expect(dayStreak([], 17)).toBe(0);
  });

  it("share text shows the result without spoilers", () => {
    const t = shareSwipeDaily({ number: 17, score: 4210, stars: 2, top: 7, bestChain: 3 }, { dayStreak: 4, url: "https://x" });
    expect(t).toContain("Daily #17 ⭐⭐☆");
    expect(t).toContain("4,210 points in 40 swipes");
    expect(t).toContain("chain ×3");
    expect(t).toContain("4 days in a row");
  });
});
