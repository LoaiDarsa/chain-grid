import { describe, expect, it } from "vitest";
import {
  connectedGroup,
  emptyBoard,
  emptyCells,
  growBoard,
  isFull,
  neighbors,
  placeAndResolve,
  ROCK,
  ROCK_POINTS,
  sizeOf,
  START_SIZE,
} from "../src/engine/board";
import { dealTile, nextStage, stageFor, STAGES } from "../src/engine/dealer";
import {
  canUndo,
  choosePerk,
  dailyNumber,
  dailySeed,
  dayStreak,
  levelOf,
  LOOKOUT_REVEAL_AT,
  MAX_BOOSTERS,
  newGame,
  playMove,
  REVEAL_ROCK_AT,
  streakMultiplier,
  undo,
  useBomb,
  useHammer,
  useSwap,
  type GameState,
  type MoveResult,
} from "../src/engine/game";
import { goalText, makeGoal, progressGoal, type Goal } from "../src/engine/goals";
import { offerPerks, PERK_IDS } from "../src/engine/perks";
import { nextRandom } from "../src/engine/rng";
import { shareText } from "../src/engine/share";

/** Build a board from a square picture: digits are tiles, "." is empty, "#" is a rock. */
function board(rows: string[]): number[] {
  return rows.join("").split("").map((ch) => (ch === "." ? 0 : ch === "#" ? ROCK : Number(ch)));
}

/** Play `cell`, first picking the first offered perk if a choice is pending. */
function step(s: GameState, cell: (s: GameState) => number): MoveResult {
  if (s.perkOffer) s = choosePerk(s, s.perkOffer[0])!;
  return playMove(s, cell(s))!;
}
const firstEmpty = (s: GameState) => s.board.findIndex((v) => v === 0);

/** Play the first empty cell until `done` says stop (or the game ends). */
function autoplay(s: GameState, done: (s: GameState, r: MoveResult) => boolean) {
  let last: MoveResult | null = null;
  for (let guard = 0; guard < 500 && !s.over; guard++) {
    last = step(s, firstEmpty);
    s = last.state;
    if (done(s, last)) break;
  }
  return { s, last };
}

describe("rng", () => {
  it("is deterministic for a seed", () => {
    const a = nextRandom(42);
    expect(a).toEqual(nextRandom(42));
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[0]).toBeLessThan(1);
  });
});

describe("fair dealer", () => {
  it("every stage's odds add up to 100%", () => {
    for (const stage of STAGES) {
      expect(stage.odds.reduce((sum, [, p]) => sum + p, 0)).toBeCloseTo(1, 10);
    }
  });

  it("stages start at deal 0 and only get harder or bigger in order", () => {
    expect(STAGES[0].fromDeal).toBe(0);
    expect(STAGES[0].boardSize).toBe(START_SIZE);
    for (let i = 1; i < STAGES.length; i++) {
      expect(STAGES[i].fromDeal).toBeGreaterThan(STAGES[i - 1].fromDeal);
      expect(STAGES[i].level).toBe(STAGES[i - 1].level + 1);
      expect(STAGES[i].boardSize).toBeGreaterThanOrEqual(STAGES[i - 1].boardSize);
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

  it("rocks never come slower as levels go up", () => {
    const every = STAGES.slice(1).map((s) => s.rockEvery!);
    every.forEach((n, i) => {
      expect(n).toBeGreaterThanOrEqual(1);
      if (i > 0) expect(n).toBeLessThanOrEqual(every[i - 1]);
    });
  });

  it("deals the same tiles no matter how the player plays (no rigging)", () => {
    const seed = dailySeed(new Date(2026, 11, 9));
    const tilesPlayed = (order: (s: GameState) => number) => {
      let s: GameState = newGame("daily", seed);
      const seen: number[] = [];
      while (!s.over && seen.length < 60) {
        seen.push(s.current);
        s = step(s, order).state;
      }
      return seen;
    };
    const a = tilesPlayed(firstEmpty);
    const b = tilesPlayed((s) => s.board.lastIndexOf(0));
    const c = tilesPlayed((s) => emptyCells(s.board)[Math.floor(emptyCells(s.board).length / 2)]);
    const n = Math.min(a.length, b.length, c.length);
    expect(n).toBeGreaterThan(20);
    expect(a.slice(0, n)).toEqual(b.slice(0, n));
    expect(a.slice(0, n)).toEqual(c.slice(0, n));
  });
});

describe("board", () => {
  it("finds neighbours without wrapping around edges, for any size", () => {
    expect(neighbors(0, 5).sort((a, b) => a - b)).toEqual([1, 5]);
    expect(neighbors(4, 5).sort((a, b) => a - b)).toEqual([3, 9]);
    expect(neighbors(12, 5)).toHaveLength(4);
    expect(neighbors(6, 7).sort((a, b) => a - b)).toEqual([5, 13]);
  });

  it("finds connected groups of equal tiles", () => {
    const b = board(["11...", ".1...", ".....", "...22", "....2"]);
    expect(connectedGroup(b, 0)).toEqual([0, 1, 6]);
    expect(connectedGroup(b, 19)).toEqual([18, 19, 24]);
    expect(connectedGroup(b, 2)).toEqual([]);
  });

  it("merges three matching tiles into the next number at the placed cell", () => {
    const r = placeAndResolve(board([".....", ".....", ".1.1.", ".....", "....."]), 12, 1);
    expect(r.board[12]).toBe(2);
    expect(r.board[11]).toBe(0);
    expect(r.board[13]).toBe(0);
    expect(r.points).toBe(2 * 3 * 10);
  });

  it("does not merge only two matching tiles", () => {
    const r = placeAndResolve(board([".....", ".....", ".1...", ".....", "....."]), 12, 1);
    expect(r.board[12]).toBe(1);
    expect(r.steps).toHaveLength(0);
  });

  it("chains merges and multiplies points", () => {
    const r = placeAndResolve(board(["..2..", "..2..", ".1.1.", ".....", "....."]), 12, 1);
    expect(r.steps.map((s) => [s.from, s.to, s.chain])).toEqual([
      [1, 2, 1],
      [2, 3, 2],
    ]);
    expect(r.board.filter((v) => v !== 0)).toEqual([3]);
    expect(r.points).toBe(2 * 3 * 10 + 3 * 3 * 10 * 2);
  });

  it("refuses to place on an occupied cell and knows when it is full", () => {
    const b = emptyBoard();
    b[0] = 1;
    expect(() => placeAndResolve(b, 0, 2)).toThrow();
    expect(isFull(emptyBoard())).toBe(false);
    expect(isFull(Array(25).fill(1))).toBe(true);
  });

  it("grows while keeping every tile in place", () => {
    const b = board(["1#...", ".2...", "..3..", "...4.", "....5"]);
    const g6 = growBoard(b, 6, 0);
    expect(sizeOf(g6.board)).toBe(6);
    expect(g6.board.filter((v) => v !== 0)).toEqual([1, ROCK, 2, 3, 4, 5]);
    expect(g6.board[g6.map(24)]).toBe(5);
    expect(g6.map(24)).toBe(4 * 6 + 4);
    const g7 = growBoard(g6.board, 7, 1);
    expect(g7.board[g7.map(0)]).toBe(1);
    expect(g7.map(0)).toBe(8); // moved one row down and one column right
    expect(emptyCells(g7.board)).toHaveLength(49 - 6);
    expect(() => growBoard(b, 4, 0)).toThrow();
  });
});

describe("rocks", () => {
  it("are ignored by merges and block placement", () => {
    const b = board(["1#1..", ".....", ".....", ".....", "....."]);
    expect(connectedGroup(b, 1)).toEqual([]);
    expect(() => placeAndResolve(b, 1, 1)).toThrow();
  });

  it("get smashed by a merge landing next to them, for bonus points", () => {
    const b = board([".#...", "1.1..", ".#.#.", ".....", "....."]);
    const r = placeAndResolve(b, 6, 1);
    expect(r.steps[0].smashed).toEqual([1, 11]);
    expect(r.board[13]).toBe(ROCK); // not touching the landing square
    expect(r.points).toBe(2 * 3 * 10 + 2 * ROCK_POINTS);
  });

  it("with Rock Breaker, also get smashed diagonally from the landing square", () => {
    const b3 = board(["#....", "1.1#.", "..#..", ".....", "....."]);
    expect(placeAndResolve(b3, 6, 1).steps[0].smashed).toEqual([]);
    expect(placeAndResolve(b3, 6, 1, { smashDiagonal: true }).steps[0].smashed).toEqual([0, 12]);
    expect(placeAndResolve(b3, 6, 1, { smashDiagonal: true }).board[8]).toBe(ROCK);
  });

  it("never drop in level 1, then count down, reveal the square, and land on it", () => {
    const { s: l2 } = autoplay(newGame("endless", 4242), (x) => levelOf(x) === 2);
    expect(l2.board.includes(ROCK)).toBe(false);
    expect(l2.rockIn).toBe(STAGES[1].rockEvery);
    let s = l2;
    let revealed: number[] = [];
    for (let guard = 0; guard < 50; guard++) {
      if (s.rockIn! <= REVEAL_ROCK_AT) {
        expect(s.rockTargets.length).toBeGreaterThan(0);
        for (const t of s.rockTargets) expect(s.board[t]).toBe(0);
        revealed = s.rockTargets;
      } else {
        expect(s.rockTargets).toEqual([]);
      }
      const r = step(s, (x) => x.board.findIndex((v, i) => v === 0 && !x.rockTargets.includes(i)));
      if (r.rocksDropped.length && !r.grew) {
        expect(r.rocksDropped).toEqual(revealed);
        for (const d of r.rocksDropped) expect(r.state.board[d]).toBe(ROCK);
        return;
      }
      s = r.state;
    }
    throw new Error("no rock dropped");
  });

  it("reveal a new square if the player fills the revealed one", () => {
    const { s } = autoplay(newGame("endless", 99), (x) => x.rockTargets.length > 0);
    const target = s.rockTargets[0];
    const r = step(s, () => target);
    if (!r.rocksDropped.length) {
      expect(r.state.rockTargets).not.toContain(target);
      for (const t of r.state.rockTargets) expect(r.state.board[t]).toBe(0);
    } else {
      expect(r.rocksDropped).not.toContain(target);
    }
  });

  it("can fall several at once in a rock storm, all revealed first", () => {
    const storm = STAGES.find((s) => (s.rocksPerDrop ?? 1) > 1);
    if (!storm) return;
    const s0: GameState = { ...newGame("endless", 8), dealt: storm.fromDeal + 1, board: emptyBoard(storm.boardSize), rockIn: 3, rockTargets: [] };
    const r1 = step(s0, firstEmpty);
    expect(r1.state.rockTargets).toHaveLength(storm.rocksPerDrop!);
    const r2 = step(r1.state, (x) => x.board.findIndex((v, i) => v === 0 && !x.rockTargets.includes(i)));
    const r3 = r2.rocksDropped.length ? r2 : step(r2.state, (x) => x.board.findIndex((v, i) => v === 0 && !x.rockTargets.includes(i)));
    expect(r3.rocksDropped).toHaveLength(storm.rocksPerDrop!);
  });

  it("undo restores the rock countdown exactly", () => {
    const { s } = autoplay(newGame("endless", 7), (x) => x.rockTargets.length > 0);
    const r = step(s, firstEmpty);
    const back = undo(r.state)!;
    expect([back.rockIn, back.rockTargets, back.rockRng]).toEqual([s.rockIn, s.rockTargets, s.rockRng]);
    expect(back.board).toEqual(s.board);
  });
});

describe("game", () => {
  it("rejects moves on taken cells", () => {
    const r = playMove(newGame("endless", 7), 0)!;
    expect(playMove(r.state, 0)).toBeNull();
  });

  it("ends when the board fills up", () => {
    const { s } = autoplay(newGame("endless", 99), () => false);
    expect(s.over).toBe(true);
    expect(isFull(s.board)).toBe(true);
  });

  it("undo restores the exact previous state, once per game", () => {
    const g0 = newGame("daily", 20261209);
    const g1 = playMove(g0, 3)!.state;
    expect(canUndo(g1)).toBe(true);
    const back = undo(g1)!;
    expect([back.board, back.current, back.next, back.rng, back.score]).toEqual([g0.board, g0.current, g0.next, g0.rng, g0.score]);
    const again = playMove(back, 3)!.state;
    expect(again.board).toEqual(g1.board);
    expect(canUndo(again)).toBe(false);
  });

  it("gives everyone the same daily puzzle and changes it every day", () => {
    const a = newGame("daily", dailySeed(new Date(2026, 11, 9, 8, 0)));
    const b = newGame("daily", dailySeed(new Date(2026, 11, 9, 23, 0)));
    const c = newGame("daily", dailySeed(new Date(2026, 11, 10)));
    expect([a.current, a.next, a.rng, a.goalRng]).toEqual([b.current, b.next, b.rng, b.goalRng]);
    expect(a.rng).not.toBe(c.rng);
  });

  it("numbers daily puzzles from launch day and counts day streaks", () => {
    expect(dailyNumber(new Date(2026, 11, 1))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 9, 22))).toBe(9);
    expect(dayStreak([], 10)).toBe(0);
    expect(dayStreak([8, 9, 10], 10)).toBe(3);
    expect(dayStreak([8, 9], 10)).toBe(2);
    expect(dayStreak([7, 8], 10)).toBe(0);
  });

  it("hot streak multiplies points on consecutive merging moves and resets on a miss", () => {
    expect([1, 2, 3, 4, 5, 9].map(streakMultiplier)).toEqual([1, 1.5, 2, 2.5, 3, 3]);
    let s: GameState = { ...newGame("endless", 5), board: board([".1.1.", ".....", ".1.1.", ".....", ".1.1."]), current: 1, next: 1 };
    const m1 = playMove(s, 2)!;
    expect([m1.state.streak, m1.multiplier]).toEqual([1, 1]);
    s = { ...m1.state, current: 1 };
    const m2 = playMove(s, 12)!;
    expect([m2.state.streak, m2.multiplier, m2.points]).toEqual([2, 1.5, Math.round(m2.basePoints * 1.5)]);
    s = { ...m2.state, current: 1 };
    const m3 = playMove(s, 22)!;
    expect([m3.state.streak, m3.multiplier]).toEqual([3, 2]);
    const miss = playMove({ ...m3.state, current: 3 }, 0)!;
    expect([miss.state.streak, miss.points]).toEqual([0, 0]);
  });

  it("levels up as tiles are dealt, independent of score", () => {
    let s = newGame("endless", 31);
    let ups = 0;
    while (!s.over && s.moves < 200) {
      const r = step(s, firstEmpty);
      if (r.levelUp) {
        ups++;
        expect(r.level).toBe(levelOf(s) + 1);
      }
      s = r.state;
    }
    expect(ups).toBe(levelOf(s) - 1);
  });

  it("builds a spoiler-free share text", () => {
    const s = { ...newGame("daily", 1), score: 1230, topTile: 5, longestChain: 3, rocksSmashed: 4, goalsDone: 2 };
    const text = shareText(s, new Date(2026, 11, 9), { dayStreak: 4 });
    for (const bit of ["Daily #9", "Score 1230", "×3", "4 days in a row", "4 rocks", "2 goals"]) expect(text).toContain(bit);
  });
});

describe("board growth and perks", () => {
  const sizeAt = (level: number) => STAGES.find((s) => s.level === level)!.boardSize;

  it("grows the board when a level asks for it, then asks for a perk", () => {
    const growLevel = STAGES.find((s) => s.boardSize > START_SIZE)!.level;
    let s = newGame("endless", 2024);
    let r: MoveResult | null = null;
    for (let guard = 0; guard < 300 && !s.over; guard++) {
      r = step(s, firstEmpty);
      s = r.state;
      if (r.grew) break;
    }
    expect(r!.grew).not.toBeNull();
    expect(r!.level).toBe(growLevel);
    expect(sizeOf(s.board)).toBe(sizeAt(growLevel));
    expect(s.perkOffer).toHaveLength(3);
    expect(new Set(s.perkOffer).size).toBe(3);
    expect(playMove(s, firstEmpty(s))).toBeNull(); // must pick a perk first
    const picked = choosePerk(s, s.perkOffer![1])!;
    expect(picked.perkOffer).toBeNull();
    expect(playMove(picked, firstEmpty(picked))).not.toBeNull();
  });

  it("keeps every tile through growth", () => {
    const s0: GameState = { ...newGame("endless", 5), dealt: STAGES.find((s) => s.boardSize === 6)!.fromDeal, board: board(["1....", ".2...", "..3..", "...4.", "....#"]), current: 5 };
    const r = playMove(s0, 1)!;
    expect(r.grew).toMatchObject({ from: 5, to: 6 });
    const kept = r.state.board.filter((v) => v > 0 || v === ROCK).sort();
    expect(kept).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, ROCK]));
  });

  it("reaches the largest board in a long game", () => {
    const { s } = autoplay(newGame("endless", 555), (x) => sizeOf(x.board) === STAGES[STAGES.length - 1].boardSize);
    if (!s.over) expect(sizeOf(s.board)).toBe(STAGES[STAGES.length - 1].boardSize);
  });

  it("offers perks the player doesn't own (Toolkit can repeat)", () => {
    const [offer] = offerPerks(9, ["breaker", "shield"]);
    expect(offer).toHaveLength(3);
    for (const p of offer) expect(["slowRocks", "lookout", "toolkit"]).toContain(p);
    const [all] = offerPerks(9, PERK_IDS);
    expect(all).toEqual(["toolkit"]);
  });

  it("Toolkit gives one of each tool, other perks are kept", () => {
    const base: GameState = { ...newGame("endless", 1), perkOffer: ["toolkit", "shield", "lookout"] };
    const t = choosePerk(base, "toolkit")!;
    expect([t.hammers, t.bombs, t.swaps, t.perks]).toEqual([1, 1, 1, []]);
    expect(choosePerk(base, "shield")!.perks).toEqual(["shield"]);
    expect(choosePerk(base, "breaker")).toBeNull();
  });

  it("Streak Shield forgives one miss per streak", () => {
    let s: GameState = { ...newGame("endless", 5), perks: ["shield"], board: board([".1.1.", ".....", ".....", ".....", "....."]), current: 1 };
    s = playMove(s, 2)!.state;
    expect(s.streak).toBe(1);
    s = playMove({ ...s, current: 3 }, 24)!.state; // miss, shielded
    expect(s.streak).toBe(1);
    s = playMove({ ...s, current: 4 }, 20)!.state; // second miss, streak ends
    expect(s.streak).toBe(0);
  });

  it("Slow Rocks and Lookout change the rock timing", () => {
    const { s } = autoplay(newGame("endless", 4242), (x) => levelOf(x) === 2);
    const every = STAGES[1].rockEvery!;
    expect(s.rockIn).toBe(every);
    const slow: GameState = { ...s, perks: ["slowRocks"], rockIn: null };
    expect(step(slow, firstEmpty).state.rockIn).toBe(every + 1);
    const look: GameState = { ...s, perks: ["lookout"], rockIn: LOOKOUT_REVEAL_AT + 1, rockTargets: [] };
    expect(step(look, firstEmpty).state.rockTargets.length).toBeGreaterThan(0);
    const plain: GameState = { ...s, perks: [], rockIn: LOOKOUT_REVEAL_AT + 1, rockTargets: [] };
    expect(step(plain, firstEmpty).state.rockTargets).toEqual([]);
  });
});

describe("goals", () => {
  const facts = (over: Partial<Parameters<typeof progressGoal>[1]> = {}) => ({ steps: [], points: 0, streak: 0, empties: 10, ...over });
  const g = (kind: Goal["kind"], target: number, window = 5): Goal => ({ kind, target, progress: 0, movesLeft: window, window, reward: "hammer" });
  const merge = (to: number, size = 3, smashed: number[] = []) => ({ group: Array.from({ length: size }, (_, i) => i), at: 0, from: to - 1, to, chain: 1, smashed, points: 10 });

  it("always reward a tool", () => {
    for (let seed = 1; seed < 200; seed++) {
      const [goal] = makeGoal(seed, 1 + (seed % 5));
      expect(["hammer", "bomb", "swap"]).toContain(goal.reward);
    }
  });

  it("are deterministic for a seed and level", () => {
    expect(makeGoal(123, 3)).toEqual(makeGoal(123, 3));
    const [goal] = makeGoal(123, 1);
    expect(goal.movesLeft).toBe(goal.window);
    expect(goalText(goal).length).toBeGreaterThan(5);
  });

  it("track progress for every kind", () => {
    expect(progressGoal(g("make", 4), facts({ steps: [merge(4)] })).status).toBe("done");
    expect(progressGoal(g("make", 4), facts({ steps: [merge(3)] })).status).toBe("active");
    const sm = progressGoal(g("smash", 2), facts({ steps: [merge(2, 3, [5])] }));
    expect([sm.status, sm.goal.progress]).toEqual(["active", 1]);
    expect(progressGoal(sm.goal, facts({ steps: [merge(2, 3, [6])] })).status).toBe("done");
    expect(progressGoal(g("chain", 2), facts({ steps: [merge(2), { ...merge(3), chain: 2 }] })).status).toBe("done");
    expect(progressGoal(g("streak", 3), facts({ streak: 3 })).status).toBe("done");
    expect(progressGoal(g("score", 100), facts({ points: 120 })).status).toBe("done");
    expect(progressGoal(g("room", 12), facts({ empties: 12 })).status).toBe("done");
  });

  it("fail when the moves run out", () => {
    const r1 = progressGoal(g("make", 9, 2), facts());
    expect(r1.status).toBe("active");
    expect(progressGoal(r1.goal, facts()).status).toBe("failed");
  });

  it("appear during a run, and pay out their reward when completed", () => {
    const { s, last } = autoplay(newGame("endless", 77), (_x, r) => r.newGoal !== null);
    expect(last!.newGoal).not.toBeNull();
    expect(s.goal).toEqual(last!.newGoal);
    const forced: GameState = { ...s, goal: { ...s.goal!, kind: "score", target: 1, reward: "hammer" }, board: board([".1.1.", ".....", ".....", ".....", "....."]), current: 1 };
    const r = playMove(forced, 2)!;
    expect(r.goalResult?.status).toBe("done");
    expect(r.state.hammers).toBe(s.hammers + 1);
    expect(r.state.goal).toBeNull();
    expect(r.state.goalsDone).toBe(s.goalsDone + 1);
  });
});

describe("boosters", () => {
  it("Hammer smashes a rock or tile, isn't a move, and can rescue a full board", () => {
    const full: GameState = { ...newGame("endless", 3), board: Array(25).fill(2).map((v, i) => (i === 7 ? ROCK : v)), over: true, hammers: 1 };
    const s = useHammer(full, 7)!;
    expect([s.board[7], s.hammers, s.over, s.rocksSmashed, s.moves, s.dealt]).toEqual([0, 0, false, 1, full.moves, full.dealt]);
    expect(useHammer(s, 3)).toBeNull(); // no hammers left
    expect(useHammer({ ...s, hammers: 1 }, 7)).toBeNull(); // empty square
  });

  it("Bomb clears a 3×3 area (smaller at edges), isn't a move, and can rescue a full board", () => {
    const full: GameState = { ...newGame("endless", 3), board: Array(25).fill(2).map((v, i) => (i === 6 || i === 24 ? ROCK : v)), over: true, bombs: 1 };
    const s = useBomb(full, 12)!;
    expect(emptyCells(s.board)).toEqual([6, 7, 8, 11, 12, 13, 16, 17, 18]);
    expect([s.bombs, s.over, s.rocksSmashed, s.moves]).toEqual([0, false, 1, full.moves]);
    const corner = useBomb({ ...full, bombs: 1 }, 0)!;
    expect(emptyCells(corner.board)).toEqual([0, 1, 5, 6]);
    expect(useBomb({ ...newGame("endless", 3), bombs: 1 }, 12)).toBeNull(); // nothing to blow up
    expect(useBomb({ ...full, bombs: 0 }, 12)).toBeNull();
  });

  it("Swap exchanges Now and Next without touching the dealer", () => {
    const s0: GameState = { ...newGame("endless", 3), current: 1, next: 2, swaps: 1 };
    const s = useSwap(s0)!;
    expect([s.current, s.next, s.swaps, s.rng]).toEqual([2, 1, 0, s0.rng]);
    expect(useSwap(s)).toBeNull();
    expect(useSwap({ ...s0, next: 1 })).toBeNull(); // nothing to swap
  });

  it("cap at the maximum", () => {
    const base: GameState = { ...newGame("endless", 1), hammers: MAX_BOOSTERS, perkOffer: ["toolkit"] };
    expect(choosePerk(base, "toolkit")!.hammers).toBe(MAX_BOOSTERS);
  });
});
