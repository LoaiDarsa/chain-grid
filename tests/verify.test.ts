import { describe, expect, it } from "vitest";
import { canSwipe, DIRS, newSwipeGame, PLAIN_RULES, swipe, type Dir, type SwipeState } from "../src/engine/swipe";
import { DAILY_SWIPES, dailyLines, dailySeed, dailyStars, replayDaily } from "../src/engine/swipe-daily";
import { checkDaily, checkFree, cleanNickname, dateOfDaily, decodeSwipes, encodeSwipes, isoWeek, openDailies } from "../src/engine/verify";

/** Plays with a simple rotating style until `stop`; returns the swipes. */
function playOut(start: SwipeState, stop: (s: SwipeState) => boolean) {
  let s = start;
  const dirs: Dir[] = [];
  for (let k = 0; !stop(s); k++) {
    const d = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x));
    if (!d) break;
    s = swipe(s, d)!.state;
    dirs.push(d);
  }
  return { s, dirs };
}

describe("checking runs (leaderboards)", () => {
  it("swipes travel as letters and come back the same", () => {
    const dirs: Dir[] = ["up", "left", "down", "right", "up"];
    expect(encodeSwipes(dirs)).toBe("uldru");
    expect(decodeSwipes("uldru")).toEqual(dirs);
    expect(decodeSwipes("ulx")).toBeNull();
  });

  it("a finished Daily replays to the same score, and the server works out the stars itself", () => {
    const day = 17;
    const date = dateOfDaily(day);
    expect(dailySeed(date)).toBe(20261217);
    const { s, dirs } = playOut(newSwipeGame(dailySeed(date), PLAIN_RULES), (x) => x.over || x.moves >= DAILY_SWIPES);
    const c = checkDaily(day, encodeSwipes(dirs));
    expect(c).toMatchObject({ ok: true, score: s.score, top: s.top, swipes: s.moves, stars: dailyStars(s.score, dailyLines(date)) });
    // the game's own replay agrees
    expect(replayDaily(date, dirs).state.score).toBe(s.score);
  });

  it("the Daily is untouched by levels (its 40 swipes end before the first level)", () => {
    // regression: this exact run scored 3,235 (2 stars) on the live server on Dec 17, before levels existed
    expect(checkDaily(17, "udlr".repeat(10))).toMatchObject({ ok: true, score: 3235, stars: 2 });
  });

  it("refuses a Daily that is unfinished, too long, or has a swipe that moves nothing", () => {
    const date = dateOfDaily(17);
    const { dirs } = playOut(newSwipeGame(dailySeed(date), PLAIN_RULES), (x) => x.over || x.moves >= DAILY_SWIPES);
    expect(checkDaily(17, encodeSwipes(dirs.slice(0, 10)))).toMatchObject({ ok: false });
    expect(checkDaily(17, encodeSwipes([...dirs, "up"]))).toMatchObject({ ok: false });
    // a swipe that moves nothing: find one on the starting board
    const start = newSwipeGame(dailySeed(date), PLAIN_RULES);
    const dead = DIRS.find((d) => !canSwipe(start, d));
    if (dead) expect(checkDaily(17, encodeSwipes([dead]))).toMatchObject({ ok: false });
    // the same swipes on another day's game don't add up
    const other = checkDaily(18, encodeSwipes(dirs));
    if (other.ok) expect(other.score).not.toBe(checkDaily(17, encodeSwipes(dirs)));
  });

  it("a free game must be over, and its score is the replay's", () => {
    const { s, dirs } = playOut(newSwipeGame(12345), (x) => x.over);
    expect(s.over).toBe(true);
    expect(checkFree(12345, encodeSwipes(dirs))).toMatchObject({ ok: true, score: s.score, swipes: s.moves, stars: null });
    expect(checkFree(12345, encodeSwipes(dirs.slice(0, -1)))).toMatchObject({ ok: false, reason: "the game is not over" });
    expect(checkFree(0, "u")).toMatchObject({ ok: false });
  });

  it("open Dailies cover every time zone around the date line", () => {
    const at = (iso: string) => openDailies(Date.parse(iso));
    // 17 Dec 12:00 UTC: it is the 17th everywhere except far west (16th) and far east (18th)
    expect(at("2026-12-17T12:00:00Z")).toEqual(expect.arrayContaining([17, 18]));
    expect(at("2026-12-17T12:00:00Z")).not.toContain(15);
    expect(at("2026-12-17T00:30:00Z")).toEqual(expect.arrayContaining([16, 17]));
  });

  it("ISO weeks start on Monday", () => {
    expect(isoWeek(Date.parse("2026-12-14T00:00:00Z"))).toBe("2026-W51"); // Monday
    expect(isoWeek(Date.parse("2026-12-20T23:59:00Z"))).toBe("2026-W51"); // Sunday
    expect(isoWeek(Date.parse("2026-12-21T00:00:00Z"))).toBe("2026-W52");
    expect(isoWeek(Date.parse("2027-01-01T12:00:00Z"))).toBe("2026-W53");
  });

  it("nicknames: 3 to 16 friendly characters, any alphabet", () => {
    expect(cleanNickname("  Loai  ")).toBe("Loai");
    expect(cleanNickname("لؤي 99")).toBe("لؤي 99");
    expect(cleanNickname("ab")).toBeNull();
    expect(cleanNickname("a".repeat(17))).toBeNull();
    expect(cleanNickname("<script>")).toBeNull();
    expect(cleanNickname("Sh1t head")).toBeNull();
  });
});
