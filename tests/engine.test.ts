import { describe, expect, it } from "vitest";
import { connectedGroup, emptyBoard, isFull, neighbors, placeAndResolve, SIZE } from "../src/engine/board";
import { dealTile, TILE_ODDS } from "../src/engine/dealer";
import { canUndo, dailyNumber, dailySeed, newGame, playMove, undo, type GameState } from "../src/engine/game";
import { nextRandom } from "../src/engine/rng";
import { shareText } from "../src/engine/share";

/** Build a board from a 5x5 picture: digits are tiles, "." is empty. */
function board(rows: string[]): number[] {
  return rows.join("").split("").map((ch) => (ch === "." ? 0 : Number(ch)));
}

describe("rng", () => {
  it("is deterministic for a seed", () => {
    const a = nextRandom(42);
    const b = nextRandom(42);
    expect(a).toEqual(b);
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[0]).toBeLessThan(1);
  });
});

describe("fair dealer", () => {
  it("odds add up to 100%", () => {
    const total = TILE_ODDS.reduce((sum, [, p]) => sum + p, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("matches the published odds over many draws", () => {
    const counts = new Map<number, number>();
    let rng = 12345;
    const draws = 200_000;
    for (let i = 0; i < draws; i++) {
      let tile: number;
      [tile, rng] = dealTile(rng);
      counts.set(tile, (counts.get(tile) ?? 0) + 1);
    }
    for (const [tile, chance] of TILE_ODDS) {
      expect((counts.get(tile) ?? 0) / draws).toBeCloseTo(chance, 2);
    }
  });

  it("deals the same tiles no matter how the player plays (no rigging)", () => {
    const seed = dailySeed(new Date(2026, 11, 9));
    const tilesPlayed = (order: number[]) => {
      let s: GameState = newGame("daily", seed);
      const seen: number[] = [];
      for (const cell of order) {
        if (s.over) break;
        seen.push(s.current);
        const r = playMove(s, cell);
        if (r) s = r.state;
      }
      return seen;
    };
    const forwards = Array.from({ length: 12 }, (_, i) => i);
    const scattered = [24, 0, 12, 6, 18, 3, 21, 9, 15, 1, 23, 11];
    expect(tilesPlayed(forwards)).toEqual(tilesPlayed(scattered));
  });
});

describe("board", () => {
  it("finds neighbours without wrapping around edges", () => {
    expect(neighbors(0).sort()).toEqual([1, SIZE]);
    expect(neighbors(SIZE - 1).sort((a, b) => a - b)).toEqual([SIZE - 2, 2 * SIZE - 1]);
    expect(neighbors(12)).toHaveLength(4);
  });

  it("finds connected groups of equal tiles", () => {
    const b = board(["11...", ".1...", ".....", "...22", "....2"]);
    expect(connectedGroup(b, 0)).toEqual([0, 1, 6]);
    expect(connectedGroup(b, 19)).toEqual([18, 19, 24]);
    expect(connectedGroup(b, 2)).toEqual([]);
  });

  it("merges three matching tiles into the next number at the placed cell", () => {
    const b = board([".....", ".....", ".1.1.", ".....", "....."]);
    const r = placeAndResolve(b, 12, 1);
    expect(r.board[12]).toBe(2);
    expect(r.board[11]).toBe(0);
    expect(r.board[13]).toBe(0);
    expect(r.steps).toHaveLength(1);
    expect(r.points).toBe(2 * 3 * 10 * 1);
  });

  it("does not merge only two matching tiles", () => {
    const b = board([".....", ".....", ".1...", ".....", "....."]);
    const r = placeAndResolve(b, 12, 1);
    expect(r.board[12]).toBe(1);
    expect(r.board[11]).toBe(1);
    expect(r.steps).toHaveLength(0);
  });

  it("chains merges and multiplies points", () => {
    const b = board(["..2..", "..2..", ".1.1.", ".....", "....."]);
    const r = placeAndResolve(b, 12, 1);
    expect(r.steps.map((s) => [s.from, s.to, s.chain])).toEqual([
      [1, 2, 1],
      [2, 3, 2],
    ]);
    expect(r.board[12]).toBe(3);
    expect(r.board.filter((v) => v !== 0)).toEqual([3]);
    expect(r.points).toBe(2 * 3 * 10 * 1 + 3 * 3 * 10 * 2);
  });

  it("refuses to place on an occupied cell", () => {
    const b = emptyBoard();
    b[0] = 1;
    expect(() => placeAndResolve(b, 0, 2)).toThrow();
  });

  it("knows when the board is full", () => {
    expect(isFull(emptyBoard())).toBe(false);
    expect(isFull(Array(SIZE * SIZE).fill(1))).toBe(true);
  });
});

describe("game", () => {
  it("rejects moves on taken cells", () => {
    const g = newGame("endless", 7);
    const r = playMove(g, 0)!;
    expect(playMove(r.state, 0)).toBeNull();
  });

  it("ends when the board fills up", () => {
    let s = newGame("endless", 99);
    let guard = 0;
    while (!s.over && guard++ < 1000) {
      const free = s.board.findIndex((v) => v === 0);
      s = playMove(s, free)!.state;
    }
    expect(s.over).toBe(true);
    expect(isFull(s.board)).toBe(true);
  });

  it("undo restores the exact previous state, once per game", () => {
    const g0 = newGame("daily", 20261209);
    const g1 = playMove(g0, 3)!.state;
    expect(canUndo(g1)).toBe(true);
    const back = undo(g1)!;
    expect(back.board).toEqual(g0.board);
    expect(back.current).toBe(g0.current);
    expect(back.next).toBe(g0.next);
    expect(back.rng).toBe(g0.rng);
    expect(back.score).toBe(g0.score);
    const again = playMove(back, 3)!.state;
    expect(again.board).toEqual(g1.board);
    expect(canUndo(again)).toBe(false);
  });

  it("gives everyone the same daily puzzle and changes it every day", () => {
    const a = newGame("daily", dailySeed(new Date(2026, 11, 9, 8, 0)));
    const b = newGame("daily", dailySeed(new Date(2026, 11, 9, 23, 0)));
    const c = newGame("daily", dailySeed(new Date(2026, 11, 10)));
    expect([a.current, a.next, a.rng]).toEqual([b.current, b.next, b.rng]);
    expect(a.rng).not.toBe(c.rng);
  });

  it("numbers daily puzzles from launch day", () => {
    expect(dailyNumber(new Date(2026, 11, 1))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 9, 22))).toBe(9);
  });

  it("builds a spoiler-free share text", () => {
    let s = newGame("daily", 1);
    s = { ...s, score: 1230, topTile: 5, longestChain: 3 };
    const text = shareText(s, new Date(2026, 11, 9));
    expect(text).toContain("Daily #9");
    expect(text).toContain("Score 1230");
    expect(text).toContain("×3");
  });
});
