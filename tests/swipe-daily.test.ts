import { describe, expect, it } from "vitest";
import { dailyNumber, dailySeed, dailyStars, dateOfDaily, dayStreak, longestStreak, replayDaily, shareDaily, STAR_LINES, startDaily, weekStart } from "../src/engine/swipe-daily";
import { bagAt, canSwipe, DAILY_RULES, DIRS, dropSpot, extraAt, swipe, swipesToExtra, tileAfterNext, type Dir, type SwipeState } from "../src/engine/swipe";

const mon = new Date(2026, 11, 14);
/** Plays the Daily with a rotating style until stuck, calling `each` after every swipe. */
function playOut(date: Date, shift = 0, each: (before: SwipeState, r: NonNullable<ReturnType<typeof swipe>>, dir: Dir) => void = () => undefined) {
  let s = startDaily(date);
  const dirs: Dir[] = [];
  for (let k = shift; !s.over; k++) {
    const d = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x))!;
    const r = swipe(s, d)!;
    each(s, r, d);
    s = r.state;
    dirs.push(d);
  }
  return { s, dirs };
}

describe("the Daily", () => {
  it("is the same game for everyone on a date, and a different one the next day", () => {
    expect(startDaily(new Date(2026, 11, 17, 8))).toEqual(startDaily(new Date(2026, 11, 17, 23)));
    expect(dailySeed(new Date(2026, 11, 18))).not.toBe(dailySeed(new Date(2026, 11, 17)));
    expect(dailyNumber(new Date(2026, 11, 1))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 17))).toBe(17);
    expect(dailyNumber(dateOfDaily(400))).toBe(400);
  });

  it("extra tiles follow the published schedule: none, every 5, every 3, every 2, then every swipe", () => {
    const at = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((k) => extraAt(DAILY_RULES, k));
    expect(at(1, 30)).toEqual([]);
    expect(at(31, 60)).toEqual([35, 40, 45, 50, 55, 60]);
    expect(at(61, 90)).toEqual([63, 66, 69, 72, 75, 78, 81, 84, 87, 90]);
    expect(at(91, 120)).toHaveLength(15);
    expect(at(121, 150)).toHaveLength(30);
    expect(at(500, 509)).toHaveLength(10);
    expect(swipesToExtra(startDaily(mon))).toBe(35);
  });

  it("an extra tile is the next one in the bag, lands on the published square, and never comes when the board is full", () => {
    let extras = 0, skipped = 0;
    for (let shift = 0; shift < 4; shift++)
      for (let day = 1; day <= 20; day++)
        playOut(dateOfDaily(day), shift, (before, r) => {
          const due = extraAt(DAILY_RULES, r.state.moves);
          if (!due) return void expect(r.extra).toBeNull();
          if (!r.extra) {
            skipped++; // only when there was no room, or the game was already over
            expect(r.state.over || dropSpot(r.state) < 0).toBe(true);
            return;
          }
          extras++;
          expect(r.extra.v).toBe(tileAfterNext(before)); // shown to the player before the swipe
          // the square is the published one: take the extra tile away and ask where a drop would land
          const cells = r.state.cells.slice();
          cells[r.extra.at] = null;
          expect(dropSpot({ ...r.state, cells })).toBe(r.extra.at);
        });
    expect(extras).toBeGreaterThan(300);
    expect(skipped).toBeGreaterThan(0);
  });

  it("deals whole bags whatever the player does (no rigging)", () => {
    for (const shift of [0, 1, 2, 3]) {
      const dealt: number[] = startDaily(mon).cells.filter(Boolean).map((t) => t!.v);
      playOut(mon, shift, (_, r) => {
        dealt.push(r.spawn.v);
        if (r.extra) dealt.push(r.extra.v);
      });
      const first = dealt.slice(0, 24);
      if (shift === 0) (globalThis as { firstDeal?: number[] }).firstDeal = first;
      expect(first).toEqual((globalThis as { firstDeal?: number[] }).firstDeal); // same order for every way of playing
      for (let i = 0; i + 12 <= dealt.length; i += 12) expect(dealt.slice(i, i + 12).sort()).toEqual(bagAt(DAILY_RULES, 0));
    }
  });

  it("ends when stuck, and a saved run replays to the same state", () => {
    const { s, dirs } = playOut(mon);
    expect(DIRS.some((d) => canSwipe(s, d))).toBe(false);
    expect(replayDaily(mon, [...dirs, "up", "left"]).state).toEqual(s);
  });

  it("star lines rise and are the same every day", () => {
    expect([...STAR_LINES]).toEqual([...STAR_LINES].sort((a, b) => a - b));
    expect([0, 9_999, 10_000, 18_000, 90_000].map(dailyStars)).toEqual([0, 0, 1, 2, 3]);
  });

  it("counts days in a row, and remembers the longest run", () => {
    expect(dayStreak([15, 16, 17], 17)).toBe(3);
    expect(dayStreak([15, 16], 17)).toBe(2);
    expect(dayStreak([14, 16], 17)).toBe(1);
    expect(dayStreak([], 17)).toBe(0);
    expect(longestStreak([1, 2, 3, 7, 8, 20])).toBe(3);
    expect(longestStreak([])).toBe(0);
  });

  it("weeks run Monday to Sunday", () => {
    expect(weekStart(14)).toBe(14); // Monday 14 December
    expect(weekStart(20)).toBe(14); // Sunday
    expect(weekStart(21)).toBe(21);
  });

  it("the shared text gives the result away, not the tiles", () => {
    const t = shareDaily({ number: 17, score: 14210, stars: 2, top: 9, bestChain: 3 }, { dayStreak: 4, url: "https://x" });
    expect(t).toBe("Chain Grid Daily 17  ★★☆\n14,210 points, biggest tile 9, chain of 3\n4 days in a row\nhttps://x");
  });
});
