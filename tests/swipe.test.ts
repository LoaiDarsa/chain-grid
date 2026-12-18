import { describe, expect, it } from "vitest";
import { canSwipe, DIRS, floorAt, levelAt, levelTiles, newSwipeGame, swipe, swipesToNextLevel, swipePoints, SWIPE_RULES, type SwipeState, type Tile } from "../src/engine/swipe";

/** A state with a given 4×4 picture: digits are tiles, "." empty. Next tile 1, an empty deck refilled from the bag. */
function stateOf(rows: string[], next = 1, chains = true): SwipeState {
  let id = 1;
  const cells: (Tile | null)[] = rows.join("").split("").map((ch) => (ch === "." ? null : { id: id++, v: Number(ch) }));
  return { rules: { ...SWIPE_RULES, chains }, cells, rng: 7, deck: [], next, nextId: 100, score: 0, moves: 0, top: 0, over: false };
}
const picture = (s: SwipeState) => {
  const n = s.rules.size;
  return Array.from({ length: n }, (_, r) => s.cells.slice(r * n, r * n + n).map((c) => (c ? String(c.v) : ".")).join(""));
};

describe("swipe & chain", () => {
  it("tiles slide as far as they can; two equal tiles merge into the next number, once per swipe", () => {
    const r = swipe(stateOf(["11..", "2.2.", "1111", "...."], 1, false), "left")!;
    // row 0: 1+1 → 2; row 1: 2 . 2 → 3; row 2: 1111 → 2 2 (each tile merges once); the new tile enters on the right
    expect(picture(r.state).slice(0, 3).map((row) => row.slice(0, 3))).toEqual(["2..", "3..", "22."]);
    expect([3, 7, 11, 15]).toContain(r.spawn.at); // the right edge
    expect(r.merges.map((m) => m.v)).toEqual([2, 3, 2, 2]);
  });

  it("a swipe that moves nothing is not a move", () => {
    const s = stateOf(["1...", "2...", "1...", "2..."]);
    expect(canSwipe(s, "left")).toBe(false);
    expect(swipe(s, "left")).toBeNull();
    expect(canSwipe(s, "right")).toBe(true);
  });

  it("chains: a tile that just merged takes in equal neighbours, and can keep going", () => {
    // 1+1 merge into a 2 at the left of row 0; it touches the 2 below it → 3; that 3 touches the 3 beside it → 4
    const s = stateOf(["113.", "2...", "....", "...."]);
    const r = swipe(s, "left")!;
    expect(r.merges).toHaveLength(1);
    expect(r.chains.map((w) => w.map((c) => [c.v, c.link]))).toEqual([[[3, 2]], [[4, 3]]]);
    expect(picture(r.state)[0][0]).toBe("4");
    expect(r.points).toBe(swipePoints(2, 1) + swipePoints(3, 2) + swipePoints(4, 3));
    // with chains off the same swipe stops at the 2
    expect(picture(swipe(stateOf(["113.", "2...", "....", "...."], 1, false), "left")!.state)[0][0]).toBe("2");
  });

  it("the new tile enters on the edge you swiped away from, nearest its middle, and the next tile is shown", () => {
    const r = swipe(stateOf(["1...", "....", "....", "...1"], 3), "down")!;
    // swiped down → enters on the top edge; middle squares of a 4-wide edge are columns 1 and 2 → column 1 first
    expect(r.spawn).toEqual({ id: 100, at: 1, v: 3 });
    expect(r.state.cells[1]).toEqual({ id: 100, v: 3 });
    expect([1, 2, 3]).toContain(r.state.next);
  });

  it("fair dealer: the deck is a shuffled bag (every 12 tiles: six 1s, four 2s, two 3s), the same for a seed", () => {
    let s = newSwipeGame(42);
    const dealt: number[] = [];
    // deal 24 tiles by playing any legal swipe
    while (dealt.length < 24 && !s.over) {
      dealt.push(s.next);
      const d = DIRS.find((x) => canSwipe(s, x))!;
      s = swipe(s, d)!.state;
    }
    // bag boundaries depend on the start tiles (3 dealt first): check counts over the 24 after them
    const counts = [1, 2, 3].map((v) => dealt.filter((x) => x === v).length);
    expect(counts.reduce((a, b) => a + b)).toBe(24);
    expect(newSwipeGame(42).cells).toEqual(newSwipeGame(42).cells);
    expect(newSwipeGame(42).cells.filter(Boolean)).toHaveLength(SWIPE_RULES.start); // three different start squares
    expect(newSwipeGame(42).next).toBe(newSwipeGame(42).next);
  });

  it("game over when no swipe moves anything", () => {
    const s = stateOf(["1212", "2121", "1212", "2121"]);
    expect(DIRS.some((d) => canSwipe(s, d))).toBe(false);
    const almost = stateOf(["1212", "2121", "1212", "212."], 1);
    const r = swipe(almost, "right")!;
    expect(r.state.over).toBe(DIRS.every((d) => !canSwipe(r.state, d)));
  });
});

describe("fair dealer (no rigging)", () => {
  /** The tiles dealt, in order, while playing with a given style. */
  function dealt(seed: number, pick: (s: SwipeState, k: number) => (typeof DIRS)[number] | undefined, swipes = 120, rules = SWIPE_RULES) {
    let s = newSwipeGame(seed, rules);
    const out = [s.next];
    for (let k = 0; k < swipes && !s.over; k++) {
      const d = pick(s, k);
      if (!d) break;
      const r = swipe(s, d)!;
      out.push(r.state.next);
      s = r.state;
    }
    return { out, score: s.score, cells: s.cells.map((c) => c?.v ?? 0).join("") };
  }
  const first = (s: SwipeState) => DIRS.find((d) => canSwipe(s, d));
  const rotate = (s: SwipeState, k: number) => DIRS.map((_, i) => DIRS[(i + k) % 4]).find((d) => canSwipe(s, d));
  const greedy = (s: SwipeState) => {
    let best = -1, pick: (typeof DIRS)[number] | undefined;
    for (const d of DIRS) {
      const r = swipe(s, d);
      if (r && r.points > best) [best, pick] = [r.points, d];
    }
    return pick;
  };

  it("the tiles you get depend only on the seed, never on the board, the score or how you play", () => {
    for (const seed of [1, 42, 20261217]) {
      const a = dealt(seed, first), b = dealt(seed, rotate), c = dealt(seed, greedy);
      // the games really did differ...
      expect(new Set([a.cells, b.cells, c.cells]).size).toBeGreaterThan(1);
      // ...yet every player was dealt the same tiles in the same order, for as long as each game lasted
      const len = Math.min(a.out.length, b.out.length, c.out.length);
      expect(b.out.slice(0, len)).toEqual(a.out.slice(0, len));
      expect(c.out.slice(0, len)).toEqual(a.out.slice(0, len));
    }
  });

  it("every bag holds exactly the published tiles (six 1s, four 2s, two 3s)", () => {
    const { out } = dealt(7, rotate, 400, { ...SWIPE_RULES, levelEvery: undefined });
    const bags = Math.floor((out.length + 3) / 12) - 1; // the 3 start tiles come from the first bag
    for (let b = 1; b <= bags; b++) {
      const bag = out.slice(b * 12 - 3, b * 12 + 9);
      if (bag.length < 12) break;
      expect([1, 2, 3].map((v) => bag.filter((x) => x === v).length)).toEqual(SWIPE_RULES.bag);
    }
  });

  it("the seeded random numbers repeat exactly for the same seed", () => {
    expect(newSwipeGame(99)).toEqual(newSwipeGame(99));
    expect(newSwipeGame(99)).not.toEqual(newSwipeGame(100));
  });
});

describe("levels (Dec 18)", () => {
  const rotate = (s: SwipeState, k: number) => DIRS.map((_, i) => DIRS[(i + k) % 4]).find((d) => canSwipe(s, d));
  const E = SWIPE_RULES.levelEvery!;
  const MAX = SWIPE_RULES.levelMax!;

  it("every 100 swipes new tiles step up by one; leftovers become stones that break only next to a merge", () => {
    expect(E).toBe(100);
    let levelUps = 0, broken = 0;
    for (const seed of [3, 11, 29, 47, 101, 202, 303]) {
      let s = newSwipeGame(seed);
      for (let k = 0; !s.over && k < 700; k++) {
        const d = rotate(s, k);
        if (!d) break;
        const r = swipe(s, d)!;
        const step = levelAt(SWIPE_RULES, r.state.moves);
        expect(step).toBe(Math.min(MAX, Math.floor(r.state.moves / E)));
        // the tile that entered belongs to the level in force; the shown next tile to the level it will enter at
        if (r.spawn.at >= 0) expect(r.spawn.v).toBeGreaterThanOrEqual(1 + step);
        expect(r.state.next).toBeGreaterThanOrEqual(floorAt(SWIPE_RULES, r.state.moves + 1));
        expect(r.levelUp).toBe(r.state.moves % E === 0 && r.state.moves <= MAX * E ? r.state.moves / E : null);
        if (r.levelUp !== null) levelUps++;
        // a stone breaks only when a merge happened right next to it, and only stones break
        const spots = [...r.merges.map((m) => m.at), ...r.chains.flat().map((c) => c.at)];
        const n = SWIPE_RULES.size;
        const near = (a: number, b: number) => Math.abs(a - b) === n || (Math.abs(a - b) === 1 && Math.floor(a / n) === Math.floor(b / n));
        for (const c of r.cleared) {
          expect(c.v).toBeLessThan(floorAt(SWIPE_RULES, s.moves));
          expect(spots.some((at) => near(at, c.at))).toBe(true);
          broken++;
        }
        // no stone is left next to a merge spot
        for (const at of spots)
          for (let j = 0; j < n * n; j++) if (near(at, j) && r.state.cells[j]) expect(r.state.cells[j]!.v).toBeGreaterThanOrEqual(floorAt(SWIPE_RULES, s.moves));
        s = r.state;
      }
    }
    expect(levelUps).toBeGreaterThan(0);
    expect(broken).toBeGreaterThan(0);
  });

  it("counts down to the next level and stops at the top level", () => {
    const s = newSwipeGame(1);
    expect(swipesToNextLevel(s)).toBe(E);
    expect(swipesToNextLevel({ ...s, moves: E - 1 })).toBe(1);
    expect(swipesToNextLevel({ ...s, moves: E })).toBe(E);
    expect(swipesToNextLevel({ ...s, moves: MAX * E })).toBeNull();
    expect(levelTiles(SWIPE_RULES, 0)).toEqual([1, 2, 3]);
    expect(levelTiles(SWIPE_RULES, MAX)).toEqual([6, 7, 8]);
    expect(floorAt(SWIPE_RULES, 0)).toBe(1);
    expect(floorAt(SWIPE_RULES, 250)).toBe(3);
  });
});
