import { describe, expect, it } from "vitest";
import { connectedGroup, emptyBoard, isFull, neighbors, placeAndResolve, ROCK, ROCK_POINTS, SIZE } from "../src/engine/board";
import { dealTile, nextStage, stageFor, STAGES } from "../src/engine/dealer";
import {
  canUndo,
  dailyNumber,
  dailySeed,
  dayStreak,
  levelOf,
  REVEAL_ROCK_AT,
  newGame,
  playMove,
  streakMultiplier,
  undo,
  type GameState,
} from "../src/engine/game";
import { nextRandom } from "../src/engine/rng";
import { shareText } from "../src/engine/share";

/** Build a board from a 5x5 picture: digits are tiles, "." is empty, "#" is a rock. */
function board(rows: string[]): number[] {
  return rows.join("").split("").map((ch) => (ch === "." ? 0 : ch === "#" ? ROCK : Number(ch)));
}

/** Play the first empty cell until `done` says stop (or the game ends). */
function autoplay(s: GameState, done: (s: GameState, r: ReturnType<typeof playMove>) => boolean) {
  let last: ReturnType<typeof playMove> = null;
  for (let guard = 0; guard < 500 && !s.over; guard++) {
    last = playMove(s, s.board.findIndex((v) => v === 0));
    s = last!.state;
    if (done(s, last)) break;
  }
  return { s, last };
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
  it("every stage's odds add up to 100%", () => {
    for (const stage of STAGES) {
      const total = stage.odds.reduce((sum, [, p]) => sum + p, 0);
      expect(total).toBeCloseTo(1, 10);
    }
  });

  it("stages start at deal 0 and get harder in order", () => {
    expect(STAGES[0].fromDeal).toBe(0);
    for (let i = 1; i < STAGES.length; i++) {
      expect(STAGES[i].fromDeal).toBeGreaterThan(STAGES[i - 1].fromDeal);
      expect(STAGES[i].level).toBe(STAGES[i - 1].level + 1);
    }
    expect(stageFor(0).level).toBe(1);
    expect(stageFor(STAGES[1].fromDeal).level).toBe(2);
    expect(nextStage(0)).toBe(STAGES[1]);
    expect(nextStage(10_000)).toBeNull();
  });

  it("matches the published odds of each stage over many draws", () => {
    for (const stage of STAGES) {
      const counts = new Map<number, number>();
      let rng = 12345 + stage.level;
      const draws = 200_000;
      for (let i = 0; i < draws; i++) {
        let tile: number;
        [tile, rng] = dealTile(rng, stage.fromDeal);
        counts.set(tile, (counts.get(tile) ?? 0) + 1);
      }
      for (const [tile, chance] of stage.odds) {
        expect((counts.get(tile) ?? 0) / draws).toBeCloseTo(chance, 2);
      }
    }
  });

  it("starts gentle: level 1 deals only 1-3 and has no rocks", () => {
    let rng = 777;
    expect(STAGES[0].rockEvery).toBeNull();
    for (let i = 0; i < STAGES[1].fromDeal; i++) {
      let tile: number;
      [tile, rng] = dealTile(rng, i);
      expect([1, 2, 3]).toContain(tile);
    }
  });

  it("rocks come faster at every level after the first", () => {
    const every = STAGES.slice(1).map((s) => s.rockEvery!);
    every.forEach((n, i) => {
      expect(n).toBeGreaterThanOrEqual(REVEAL_ROCK_AT);
      if (i > 0) expect(n).toBeLessThan(every[i - 1]);
    });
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
    const text = shareText(s, new Date(2026, 11, 9), { dayStreak: 4 });
    expect(text).toContain("Daily #9");
    expect(text).toContain("Score 1230");
    expect(text).toContain("×3");
    expect(text).toContain("4-day streak");
  });

  it("hot streak multiplies points on consecutive merging moves and resets on a miss", () => {
    expect([1, 2, 3, 4, 5, 9].map(streakMultiplier)).toEqual([1, 1.5, 2, 2.5, 3, 3]);
    // Three moves in a row that each merge three 1s.
    const g0 = newGame("endless", 5);
    const b = board([".1.1.", ".....", ".1.1.", ".....", ".1.1."]);
    let s: GameState = { ...g0, board: b, current: 1, next: 1 };
    const m1 = playMove(s, 2)!;
    expect(m1.state.streak).toBe(1);
    expect(m1.multiplier).toBe(1);
    expect(m1.points).toBe(m1.basePoints);
    s = { ...m1.state, current: 1 };
    const m2 = playMove(s, 12)!;
    expect(m2.state.streak).toBe(2);
    expect(m2.multiplier).toBe(1.5);
    expect(m2.points).toBe(Math.round(m2.basePoints * 1.5));
    s = { ...m2.state, current: 1 };
    const m3 = playMove(s, 22)!;
    expect(m3.state.streak).toBe(3);
    expect(m3.multiplier).toBe(2);
    s = { ...m3.state, current: 3 };
    const miss = playMove(s, 0)!;
    expect(miss.steps).toHaveLength(0);
    expect(miss.state.streak).toBe(0);
    expect(miss.points).toBe(0);
  });

  it("levels up as tiles are dealt, independent of score", () => {
    let s = newGame("endless", 31);
    expect(levelOf(s)).toBe(1);
    let ups = 0;
    while (!s.over && s.moves < 200) {
      const free = s.board.findIndex((v) => v === 0);
      const r = playMove(s, free)!;
      if (r.levelUp) {
        ups++;
        expect(r.level).toBe(levelOf(s) + 1);
      }
      s = r.state;
    }
    expect(levelOf(s)).toBeGreaterThan(1);
    expect(ups).toBe(levelOf(s) - 1);
  });

  it("undo also restores level progress and streak", () => {
    const g0: GameState = { ...newGame("endless", 3), board: board([".1.1.", ".....", ".....", ".....", "....."]), current: 1 };
    const g1 = playMove(g0, 2)!.state;
    expect(g1.streak).toBe(1);
    const back = undo(g1)!;
    expect(back.streak).toBe(0);
    expect(back.dealt).toBe(g0.dealt);
  });

  it("counts consecutive daily streaks", () => {
    expect(dayStreak([], 10)).toBe(0);
    expect(dayStreak([8, 9, 10], 10)).toBe(3);
    expect(dayStreak([8, 9], 10)).toBe(2); // today not played yet: streak still alive
    expect(dayStreak([7, 9, 10], 10)).toBe(2);
    expect(dayStreak([7, 8], 10)).toBe(0); // missed yesterday
  });

});

describe("rocks", () => {
  it("are ignored by merges and block placement", () => {
    const b = board(["1#1..", ".....", ".....", ".....", "....."]);
    expect(connectedGroup(b, 1)).toEqual([]);
    expect(() => placeAndResolve(b, 1, 1)).toThrow();
    expect(isFull(Array(SIZE * SIZE).fill(ROCK))).toBe(true);
  });

  it("get smashed by a merge next to them, for bonus points", () => {
    const b = board([".#...", "1.1..", ".#.#.", ".....", "....."]);
    const r = placeAndResolve(b, 6, 1);
    expect(r.steps[0].smashed).toEqual([1, 11]);
    expect(r.board[1]).toBe(0);
    expect(r.board[11]).toBe(0);
    expect(r.board[13]).toBe(ROCK); // not touching the square where the merge lands
    expect(r.points).toBe(2 * 3 * 10 + 2 * ROCK_POINTS);
  });

  it("never drop in level 1, then count down, reveal the square, and land on it", () => {
    let s = newGame("endless", 4242);
    const { s: l1 } = autoplay(s, (x) => levelOf(x) === 2);
    expect(l1.board.includes(ROCK)).toBe(false);
    expect(l1.rockIn).toBe(STAGES[1].rockEvery);
    s = l1;
    let revealed: number | null = null;
    for (let guard = 0; guard < 50; guard++) {
      if (s.rockIn! <= REVEAL_ROCK_AT) {
        expect(s.rockTarget).not.toBeNull();
        expect(s.board[s.rockTarget!]).toBe(0);
        revealed = s.rockTarget;
      } else {
        expect(s.rockTarget).toBeNull();
      }
      // play anywhere except the revealed square
      const cell = s.board.findIndex((v, i) => v === 0 && i !== s.rockTarget);
      const r = playMove(s, cell)!;
      if (r.rockDropped !== null) {
        expect(r.rockDropped).toBe(revealed);
        expect(r.state.board[r.rockDropped]).toBe(ROCK);
        return;
      }
      s = r.state;
    }
    throw new Error("no rock dropped");
  });

  it("reveal a new square if the player fills the revealed one", () => {
    const { s } = autoplay(newGame("endless", 99), (x) => x.rockTarget !== null);
    const target = s.rockTarget!;
    const r = playMove(s, target)!;
    if (r.rockDropped === null) {
      expect(r.state.rockTarget).not.toBe(target);
      expect(r.state.board[r.state.rockTarget!]).toBe(0);
    } else {
      expect(r.rockDropped).not.toBe(target);
    }
  });

  it("never change the tiles you are dealt", () => {
    const tiles = (order: (s: GameState) => number) => {
      let s = newGame("daily", 20261210);
      const seen: number[] = [];
      while (!s.over && seen.length < 60) {
        seen.push(s.current);
        s = playMove(s, order(s))!.state;
      }
      return seen;
    };
    const a = tiles((s) => s.board.findIndex((v) => v === 0));
    const b = tiles((s) => s.board.lastIndexOf(0));
    const n = Math.min(a.length, b.length);
    expect(n).toBeGreaterThan(20);
    expect(a.slice(0, n)).toEqual(b.slice(0, n));
  });

  it("undo restores the rock countdown exactly", () => {
    const { s } = autoplay(newGame("endless", 7), (x) => x.rockTarget !== null);
    const r = playMove(s, s.board.findIndex((v) => v === 0))!;
    const back = undo(r.state)!;
    expect([back.rockIn, back.rockTarget, back.rockRng]).toEqual([s.rockIn, s.rockTarget, s.rockRng]);
    expect(back.board).toEqual(s.board);
  });
});
