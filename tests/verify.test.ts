import { describe, expect, it } from "vitest";
import { canSwipe, DIRS, drop, dropSpot, newSwipeGame, swipe, type SwipeState } from "../src/engine/swipe";
import { dailyStars, dateOfDaily, startDaily } from "../src/engine/swipe-daily";
import { cleanNickname, nameKey, passwordProblem } from "../src/engine/accounts";
import { checkDaily, checkFree, decodeSwipes, encodeSwipes, openDailies, type Action } from "../src/engine/verify";

function playOut(start: SwipeState, dropEvery = 0) {
  let s = start;
  const acts: Action[] = [];
  for (let k = 0; !s.over; k++) {
    if (dropEvery && k % dropEvery === 0) {
      const d = drop(s);
      if (d) {
        s = d.state;
        acts.push("x");
        continue;
      }
    }
    const d = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x))!;
    s = swipe(s, d)!.state;
    acts.push(d);
  }
  return { s, acts };
}

describe("checking runs", () => {
  it("actions travel as letters and come back the same", () => {
    const acts: Action[] = ["up", "left", "x", "down", "right"];
    expect(encodeSwipes(acts)).toBe("ulxdr");
    expect(decodeSwipes("ulxdr")).toEqual(acts);
    expect(decodeSwipes("ulz")).toBeNull();
  });

  it("a Daily replays to the same score, and the server works out the stars itself", () => {
    const { s, acts } = playOut(startDaily(dateOfDaily(25)));
    expect(checkDaily(25, encodeSwipes(acts))).toEqual({ ok: true, score: s.score, top: s.top, swipes: s.moves, stars: dailyStars(s.score), bestChain: expect.any(Number) });
  });

  it("a Daily left unfinished counts with the score it had", () => {
    const { acts } = playOut(startDaily(dateOfDaily(25)));
    expect(checkDaily(25, encodeSwipes(acts.slice(0, 20)))).toMatchObject({ ok: true, swipes: 20 });
  });

  it("refuses a Daily with too many swipes, a swipe that moves nothing, drops, or nothing at all", () => {
    const { acts } = playOut(startDaily(dateOfDaily(25)));
    expect(checkDaily(25, encodeSwipes([...acts, "up"]))).toMatchObject({ ok: false });
    expect(checkDaily(25, "x")).toMatchObject({ ok: false });
    expect(checkDaily(25, "")).toMatchObject({ ok: false });
    expect(checkDaily(0, "u")).toMatchObject({ ok: false });
    expect(checkDaily(25, "u".repeat(6000))).toMatchObject({ ok: false });
    const start = startDaily(dateOfDaily(25));
    let s = start;
    while (canSwipe(s, "up")) s = swipe(s, "up")!.state;
    expect(checkDaily(25, "u".repeat(s.moves + 1))).toMatchObject({ ok: false });
  });

  it("a free game replays with its timed drops, and must be over", () => {
    const { s, acts } = playOut(newSwipeGame(12345), 9);
    expect(acts).toContain("x");
    expect(checkFree(12345, encodeSwipes(acts))).toMatchObject({ ok: true, score: s.score, swipes: s.moves, stars: null });
    expect(checkFree(12345, encodeSwipes(acts.slice(0, -1)))).toMatchObject({ ok: false, reason: "the game is not over" });
    expect(checkFree(12345, "xx")).toMatchObject({ ok: false }); // two drops without a swipe between them
    expect(checkFree(0, "u")).toMatchObject({ ok: false });
  });

  it("a free game can end because a dropped tile had no room", () => {
    // fill the board without ending the game, then let the beat run out
    for (let seed = 1; seed < 400; seed++) {
      let s = newSwipeGame(seed);
      const acts: Action[] = [];
      for (let k = 0; !s.over && k < 300; k++) {
        if (dropSpot(s) < 0 && !s.dropped) {
          expect(checkFree(seed, encodeSwipes([...acts, "x"]))).toMatchObject({ ok: true, score: s.score });
          return;
        }
        const d = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x))!;
        s = swipe(s, d)!.state;
        acts.push(d);
      }
    }
    throw new Error("no full board found");
  });

  it("open Dailies cover every time zone, plus a day for a missing connection", () => {
    const at = (iso: string) => openDailies(Date.parse(iso));
    expect(at("2026-12-17T12:00:00Z")).toEqual([16, 17, 18]);
    expect(at("2026-12-17T00:30:00Z")).toEqual([15, 16, 17]);
    expect(at("2026-12-17T23:30:00Z")).toEqual([16, 17, 18]);
  });
});

describe("names and passwords", () => {
  it("names: 3 to 16 friendly characters, any alphabet", () => {
    expect(cleanNickname("  Loai  ")).toBe("Loai");
    expect(cleanNickname("لؤي 99")).toBe("لؤي 99");
    for (const bad of ["ab", "a".repeat(17), "<script>", "Sh1t head", "___", "a\u202Eb c"]) expect(cleanNickname(bad)).toBeNull();
  });
  it("names that look the same count as the same", () => {
    expect(nameKey("Abo Lel")).toBe(nameKey("abo_lel"));
    expect(nameKey("ABOLEL")).toBe(nameKey("abo-lel"));
    expect(nameKey("Abo Lel")).not.toBe(nameKey("Abo Lil"));
  });

  it("nobody can pose as another player with a name that looks the same", () => {
    // invisible characters, piled-up marks and mixed look-alike alphabets are not allowed at all
    for (const bad of ["Loai\uFE0F", "Lo\u034Fai", "Loai\u3164", "Lo\u200Dai", "L\u043E\u0430i", "L\u03BFai", "Loa\u0321\u0322\u0327i", "\u0301Loai", "Chain Grid", "Ch4in Gr1d", "Official"]) expect(cleanNickname(bad)).toBeNull();
    // other look-alikes count as the same name
    for (const twin of ["Ioai", "LOAI", "L0AI", "lo\u00E1i", "L_o-a i", "1oai", "\uFF2C\uFF4F\uFF41\uFF49"]) expect(nameKey(twin)).toBe(nameKey("loai"));
    expect(nameKey("\u0441\u043E\u0441\u0430")).toBe(nameKey("coca")); // all Cyrillic
    expect(nameKey("\u0644\u0640\u0624\u0649")).toBe(nameKey("\u0644\u0624\u064A")); // Arabic: a stretched letter, another ya
    // and ordinary names from anywhere still work
    for (const ok of ["Zo\u00EB", "\u0633\u0627\u0631\u0629", "\u041C\u0438\u0448\u0430", "Nguy\u1EC5n", "\u0928\u0947\u0939\u093E", "\u30E6\u30AD\u3061\u3083\u3093", "\uC9C0\uBBFC\uC774", "Ali \u0639\u0644\u064A", "Jean-Luc", "Player 10"]) expect(cleanNickname(ok)).not.toBeNull();
  });
  it("passwords: long enough, not the name, not the obvious ones", () => {
    expect(passwordProblem("olive tree 7", "Loai")).toBeNull();
    for (const bad of ["short", "aaaaaaaaaa", "12345678", "password1", "x".repeat(80)]) expect(passwordProblem(bad, "Loai")).toBeTruthy();
    expect(passwordProblem("Loai Darsa", "loai_darsa")).toBeTruthy();
  });
});
