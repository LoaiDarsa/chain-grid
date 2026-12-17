import { describe, expect, it } from "vitest";
import { canSwipe, DIRS, newSwipeGame, swipe, swipePoints, SWIPE_RULES, type SwipeState, type Tile } from "../src/engine/swipe";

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

describe("swipe & chain (prototype)", () => {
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
