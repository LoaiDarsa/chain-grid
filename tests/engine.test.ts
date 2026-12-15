import { describe, expect, it } from "vitest";
import {
  areAdjacent,
  connectedGroup,
  emptyBoard,
  emptyCells,
  growBoard,
  isFull,
  neighbors,
  nextRockSquares,
  placeAndResolve,
  resolveAt,
  ROCK,
  ROCK2,
  ROCK_POINTS,
  rockOrder,
  VOID,
  sizeOf,
} from "../src/engine/board";
import { dealTile, phaseAt, wavePhases, type Phase } from "../src/engine/dealer";
import {
  canNova,
  canUndo,
  choosePerk,
  comboMultiplier,
  dailyNumber,
  dailySeed,
  dayStreak,
  FEVER_AT,
  FEVER_MULTIPLIER,
  inFever,
  LONG_BREATHER_MOVES,
  MAX_TOOLS,
  newGame,
  NOVA_COST_STEP,
  NOVA_FIRST_COST,
  NOVA_TILE_POINTS,
  novaPoints,
  phaseOf,
  playMove,
  REVEAL_ROCK_AT,
  TOOL_COST,
  undo,
  useBomb,
  useHammer,
  useNova,
  useSwap,
  type GameState,
  type MoveResult,
} from "../src/engine/game";
import { offerPerks, PERK_IDS } from "../src/engine/perks";
import { auditSolution, generatePuzzle, goalMet, goalProgress, soClose, markGoals, puzzleHint, puzzleMove, puzzleUndo, solve, starsFor, starZones, startPuzzle, tierFor, type Puzzle } from "../src/engine/puzzle";
import { isOpen, journeyProgress, labelOf, LEVELS_PER_WORLD, levelPlan, slotOf, STAR_TUNED_UNTIL, TOTAL_LEVELS, worldOf } from "../src/engine/journey";
import { fullLives, gainLives, MAX_LIVES, nextHeartIn, REFILL_MS, settle, spendLife } from "../src/engine/lives";
import { chestProgress, chestReward, chestStars, CHEST_STARS, THEMES } from "../src/engine/chests";
import { HANDMADE } from "../src/engine/handmade";
import builtLevels from "../src/engine/levels.json";
import { nextRandom } from "../src/engine/rng";
import { shareDaily, shareEndless, shareLevel } from "../src/engine/share";

/** Build a board from a square picture: digits are tiles, "." is empty, "#" is a rock, "@" a numbered rock (2 hits). */
function board(rows: string[]): number[] {
  return rows.join("").split("").map((ch) => (ch === "." ? 0 : ch === "#" ? ROCK : ch === "@" ? ROCK2 : Number(ch)));
}

/** Play `cell`, first picking the first offered perk if a choice is pending. */
function step(s: GameState, cell: (s: GameState) => number): MoveResult {
  if (s.perkOffer) s = choosePerk(s, s.perkOffer[0])!;
  return playMove(s, cell(s))!;
}
const firstEmpty = (s: GameState) => s.board.findIndex((v) => v === 0);
const firstSafe = (s: GameState) => {
  const safe = s.board.findIndex((v, i) => v === 0 && !s.rockTargets.includes(i));
  return safe >= 0 ? safe : firstEmpty(s);
};
/** First deal index of a wave. */
const waveStart = (w: number) => {
  let d = 0;
  while (phaseAt(d).wave < w) d = phaseAt(d).toDeal;
  return d;
};

/** Play until `done` says stop (or the game ends). */
function autoplay(s: GameState, done: (s: GameState, r: MoveResult) => boolean, pick = firstEmpty) {
  let last: MoveResult | null = null;
  for (let guard = 0; guard < 600 && !s.over; guard++) {
    last = step(s, pick);
    s = last.state;
    if (done(s, last)) break;
  }
  return { s, last };
}

/** A game state at a chosen point of the schedule with a chosen board. */
function at(dealt: number, pic: string[] | number[], extra: Partial<GameState> = {}): GameState {
  const b = typeof pic[0] === "string" ? board(pic as string[]) : (pic as number[]);
  return { ...newGame(5), dealt, board: b, ...extra };
}

describe("new puzzle elements (Dec 15): numbered rocks, clear to one, glowing squares, orders", () => {
  const puzzle = (pic: string[], queue: number[], goals: Puzzle["goals"], glow?: number[]): Puzzle => ({
    seed: 1, tier: 0, board: board(pic), queue, goals, par: 0, solution: [], glow,
  });

  it("a numbered rock takes two hits: the first merge next to it cracks it, the next one breaks it", () => {
    const b = board([".1.1.", "..@..", ".....", ".....", "....."]);
    const r = placeAndResolve(b, 2, 1);
    expect(r.steps[0].cracked).toEqual([7]);
    expect(r.steps[0].smashed).toEqual([]);
    expect(r.board[7]).toBe(ROCK);
    const b2 = r.board.slice();
    b2[6] = 2; b2[8] = 2; // two 2s around the cracked rock, a 2 waits at 2 already
    const r2 = placeAndResolve(b2, 12, 3);
    expect(r2.board[7]).toBe(ROCK); // no merge, no hit
    const r3 = placeAndResolve(board(["..2..", ".2#2.", ".....", ".....", "....."]), 1, 2);
    expect(r3.steps[0].smashed).toEqual([7]);
  });

  it("one merge hits a rock once, even when several merging tiles touch it; each step of a chain hits again", () => {
    // 1s at 1 and 5 both touch the rock at 6; placing at 0 merges all three: one hit
    const once = placeAndResolve(board([".1...", "1@...", ".....", ".....", "....."]), 0, 1);
    expect(once.board).toEqual(board(["2....", ".#...", ".....", ".....", "....."]));
    // 1s merge at 7 (cracks the rock at 6), then the new 2 merges with the 2s at 8 and 13 (breaks it)
    const twice = placeAndResolve(board(["..1..", ".@.2.", "..12.", ".....", "....."]), 7, 1);
    expect(twice.steps.map((s) => [s.cracked, s.smashed])).toEqual([[[6], []], [[], [6]]]);
    expect(twice.board[6]).toBe(0);
  });

  it("Clear to one: reached when a single tile is left on the board (rocks don't count)", () => {
    const p = puzzle([".1.1.", "..2..", "..2..", "....#", "....."], [1, 2], [{ kind: "clear" }]);
    let st = startPuzzle(p);
    expect(goalProgress(st, 0)).toEqual({ have: 0, need: 3, left: 3 });
    st = puzzleMove(st, 2)!.state; // 1s → 2 at 2, then 2s (2,7,12) → 3 at 2: one tile left
    expect(st.solved).toBe(true);
    expect(goalMet({ kind: "clear" }, board(["3....", ".....", ".....", "....#", "....."]), [])).toBe(true);
  });

  it("Light the glow: a merge lights the glowing squares its tiles sit on; every square lit wins", () => {
    // glow on the 1s' row and below the middle
    const p = puzzle([".1.1.", ".....", "..2..", ".....", "....."], [1, 2, 1], [{ kind: "glow" }], [1, 2, 3, 7]);
    let st = startPuzzle(p);
    st = puzzleMove(st, 2)!.state; // 1,1,1 merge on squares 1,2,3
    expect(goalProgress(st, 0)).toEqual({ have: 3, need: 4, left: 1 });
    expect(st.solved).toBe(false);
    st = puzzleMove(st, 7)!.state; // 2 between the new 2 (at 2) and the 2 at 12: lights 7
    expect(st.solved).toBe(true);
    expect(solve(p.board, p.queue, p.goals, 0, 100, undefined, undefined, p.glow)).toEqual([2, 7]);
  });

  it("Orders count every tile of that number a merge makes, chain steps included", () => {
    const p = puzzle(["1.1..", "2....", ".2...", "1.1..", "2...."], [1, 1], [{ kind: "order", tile: 2, count: 2 }]);
    let st = startPuzzle(p);
    st = puzzleMove(st, 1)!.state; // 1s → a 2 at 1 (one 2 made; it doesn't reach the 2s at 5 and 11)
    expect(goalProgress(st, 0)).toEqual({ have: 1, need: 2, left: 1 });
    st = puzzleMove(st, 16)!.state; // second 2
    expect(st.solved).toBe(true);
  });

  it("undo restores the tally (lit squares and order counts)", () => {
    const p = puzzle([".1.1.", ".....", "..2..", ".....", "....."], [1, 2], [{ kind: "glow" }], [1, 2, 3, 7]);
    const st = puzzleMove(startPuzzle(p), 2)!.state;
    expect(puzzleUndo(st)!.tally).toEqual([0]);
  });
});

describe("rng", () => {
  it("is deterministic for a seed", () => {
    const a = nextRandom(42);
    expect(a).toEqual(nextRandom(42));
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[0]).toBeLessThan(1);
  });
});

describe("pacing director (waves)", () => {
  const waves = [0, 1, 2, 3, 4, 5, 6, 7];
  const phasesOf = (w: number): Phase[] => wavePhases(w, waveStart(w));

  it("every phase's odds add up to 100%", () => {
    for (const w of waves) for (const p of phasesOf(w)) expect(p.odds.reduce((s, [, c]) => s + c, 0)).toBeCloseTo(1, 10);
  });

  it("runs Calm → Build-up → Rush → Breather, back to back, wave after wave", () => {
    let expected = 0;
    for (const w of waves) {
      const ps = phasesOf(w);
      expect(ps.map((p) => p.name)).toEqual(["calm", "build", "rush", "breather"]);
      for (const p of ps) {
        expect(p.fromDeal).toBe(expected);
        expect(phaseAt(p.fromDeal)).toEqual(p);
        expect(phaseAt(p.toDeal - 1)).toEqual(p);
        expected = p.toDeal;
      }
    }
  });

  it("only drops rocks in Build-up and Rush; Rush is faster; later waves are harder", () => {
    let prevRush = Infinity;
    let prevMean = 0;
    for (const w of waves) {
      const [calm, build, rush, breather] = phasesOf(w);
      expect(calm.rockEvery).toBeNull();
      expect(breather.rockEvery).toBeNull();
      expect(rush.rockEvery!).toBeLessThanOrEqual(build.rockEvery!);
      expect(rush.rockEvery!).toBeLessThanOrEqual(prevRush);
      prevRush = rush.rockEvery!;
      const mean = rush.odds.reduce((s, [t, c]) => s + t * c, 0);
      expect(mean).toBeGreaterThanOrEqual(prevMean);
      prevMean = mean;
    }
  });

  it("grows the board 5 → 6 → 7 at the start of waves 1 and 3", () => {
    expect(phasesOf(0)[0].boardSize).toBe(5);
    expect(phasesOf(1)[0].boardSize).toBe(6);
    expect(phasesOf(2)[0].boardSize).toBe(6);
    expect(phasesOf(3)[0].boardSize).toBe(7);
    expect(phasesOf(6)[0].boardSize).toBe(7);
  });

  it("starts gentle: the first Calm deals only 1–3", () => {
    let rng = 777;
    for (let i = 0; i < phaseAt(0).toDeal; i++) {
      let tile: number;
      [tile, rng] = dealTile(rng, i);
      expect([1, 2, 3]).toContain(tile);
    }
  });

  it("matches the published odds over many draws", () => {
    for (const deal of [0, phaseAt(0).toDeal, phasesOf(3)[2].fromDeal]) {
      const { odds } = phaseAt(deal);
      const counts = new Map<number, number>();
      let rng = 12345 + deal;
      const draws = 100_000;
      for (let i = 0; i < draws; i++) {
        let tile: number;
        [tile, rng] = dealTile(rng, deal);
        counts.set(tile, (counts.get(tile) ?? 0) + 1);
      }
      for (const [tile, chance] of odds) expect((counts.get(tile) ?? 0) / draws).toBeCloseTo(chance, 2);
    }
  });

  it("deals the same tiles no matter how the player plays (no rigging)", () => {
    const tilesPlayed = (order: (s: GameState) => number, perk: number) => {
      let s = newGame(20261209);
      const seen: number[] = [];
      while (!s.over && seen.length < 80) {
        seen.push(s.current);
        if (s.perkOffer) s = choosePerk(s, s.perkOffer[perk % s.perkOffer.length])!;
        s = playMove(s, order(s))!.state;
      }
      return seen;
    };
    const a = tilesPlayed(firstEmpty, 0);
    const b = tilesPlayed((s) => s.board.lastIndexOf(0), 1);
    const c = tilesPlayed((s) => emptyCells(s.board)[Math.floor(emptyCells(s.board).length / 2)], 2);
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
    expect([areAdjacent(0, 1, 5), areAdjacent(4, 5, 5), areAdjacent(0, 6, 5), areAdjacent(2, 7, 5)]).toEqual([true, false, false, true]);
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
    expect([r.board[11], r.board[13]]).toEqual([0, 0]);
    expect(r.points).toBe(2 * 3 * 10);
    expect(placeAndResolve(board([".....", ".....", ".1...", ".....", "....."]), 12, 1).steps).toHaveLength(0);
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

  it("resolves from a tile already on the board, and Merge Master jumps two", () => {
    const b = board([".....", ".....", ".111.", "..1..", "....."]);
    expect(resolveAt(b, 12).board[12]).toBe(2);
    expect(resolveAt(b, 12, { bigJump: true }).board[12]).toBe(3);
    const three = board([".....", ".....", ".111.", ".....", "....."]);
    expect(resolveAt(three, 12, { bigJump: true }).board[12]).toBe(2); // only groups of 4+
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
    expect(g6.map(24)).toBe(4 * 6 + 4);
    const g7 = growBoard(g6.board, 7, 1);
    expect(g7.map(0)).toBe(8);
    expect(() => growBoard(b, 4, 0)).toThrow();
  });
});

describe("rocks", () => {
  it("are ignored by merges, block placement, and get smashed next to a merge", () => {
    const b = board([".#...", "1.1..", ".#.#.", ".....", "....."]);
    expect(connectedGroup(b, 1)).toEqual([]);
    expect(() => placeAndResolve(b, 1, 1)).toThrow();
    const r = placeAndResolve(b, 6, 1);
    expect(r.steps[0].smashed).toEqual([1, 11]);
    expect(r.board[13]).toBe(ROCK);
    expect(r.points).toBe(2 * 3 * 10 + 2 * ROCK_POINTS);
  });

  it("break when they touch ANY merging tile, not only the square where it lands (Loai, level 15)", () => {
    // The 1 lands at 11; the middle of the group (12) sits right above the rock at 17.
    const b = board([".....", ".....", "..11.", "..#..", "....."]);
    const r = placeAndResolve(b, 11, 1);
    expect(r.steps[0].at).toBe(11);
    expect(r.steps[0].smashed).toEqual([17]);
    // the exact level 15 move: a 3 at 15 merges with 10, 16 and 20; 16 touches the rock at 17
    const l15 = [0, 1, 1, 3, 0, 0, ROCK, 0, ROCK, 0, 3, 1, 1, 0, 0, 0, 3, ROCK, 0, 0, 3, 0, 3, 0, 0];
    expect(placeAndResolve(l15, 15, 3).steps[0].smashed).toEqual([17]);
    // a rock touching two merging tiles breaks once
    const twice = board([".....", ".1#..", ".1...", "..1..", "....."]);
    expect(placeAndResolve(twice, 12, 1).steps[0].smashed).toEqual([7]);
  });

  it("follow the rock rule: outer ring first, clockwise from a corner, every square once", () => {
    for (const size of [5, 6, 7]) {
      for (let corner = 0; corner < 4; corner++) {
        const order = rockOrder(size, corner);
        expect(new Set(order).size).toBe(size * size);
        const ring = 4 * (size - 1);
        for (const c of order.slice(0, ring)) {
          const x = c % size;
          const y = Math.floor(c / size);
          expect(x === 0 || y === 0 || x === size - 1 || y === size - 1).toBe(true);
        }
      }
    }
    expect(rockOrder(5, 0).slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(rockOrder(5, 1)[0]).toBe(4); // top-right corner, heading down
    expect(rockOrder(5, 1)[1]).toBe(9);
  });

  it("land on the first empty square in that order, whatever your tiles are", () => {
    const a = board(["12...", ".....", ".....", ".....", "....."]);
    const b = board(["45...", ".....", ".....", ".....", "....."]);
    expect(nextRockSquares(a, 0, 2)).toEqual([2, 3]);
    expect(nextRockSquares(b, 0, 2)).toEqual(nextRockSquares(a, 0, 2));
    expect(nextRockSquares(a, 0, 1, [2])).toEqual([3]);
  });

  it("never fall in Calm; in Build-up they count down, reveal the square, and land there", () => {
    const { s: calm } = autoplay(newGame(4242), (x) => phaseOf(x).name !== "calm" || x.moves > 3);
    expect(calm.board.includes(ROCK)).toBe(false);
    const { s: build } = autoplay(newGame(4242), (x) => phaseOf(x).name === "build", firstSafe);
    expect(build.rockIn).toBe(phaseOf(build).rockEvery);
    let s = build;
    let revealed: number[] = [];
    for (let guard = 0; guard < 20; guard++) {
      if (s.rockIn! <= REVEAL_ROCK_AT) {
        expect(s.rockTargets).toEqual(nextRockSquares(s.board, s.rockCorner, phaseOf(s).rocksPerDrop));
        revealed = s.rockTargets;
      } else expect(s.rockTargets).toEqual([]);
      const r = step(s, firstSafe);
      if (r.rocksDropped.length) {
        expect(r.rocksDropped).toEqual(revealed);
        for (const d of r.rocksDropped) expect(r.state.board[d]).toBe(ROCK);
        return;
      }
      s = r.state;
    }
    throw new Error("no rock dropped");
  });

  it("arrive several at a time in late Rushes, all revealed first", () => {
    expect(wavePhases(0, 0)[2].rocksPerDrop).toBe(1);
    let d = waveStart(4);
    while (phaseAt(d).name !== "rush") d = phaseAt(d).toDeal;
    const s = at(d + 1, emptyBoard(7), { current: 5, next: 5, rockIn: 1 });
    const r = playMove(s, 24)!;
    expect(r.rocksDropped).toHaveLength(phaseAt(d).rocksPerDrop);
    expect(phaseAt(d).rocksPerDrop).toBeGreaterThan(1);
  });

  it("Long Breather keeps the start of each Build-up rock-free", () => {
    const buildStart = phaseAt(0).toDeal;
    const plain = playMove(at(buildStart, emptyBoard(5), { current: 4 }), 12)!;
    expect(plain.state.rockIn).not.toBeNull();
    const calm = playMove(at(buildStart, emptyBoard(5), { current: 4, perks: ["longBreather"] }), 12)!;
    expect(calm.state.rockIn).toBeNull();
    const later = playMove(at(buildStart + LONG_BREATHER_MOVES, emptyBoard(5), { current: 4, perks: ["longBreather"] }), 12)!;
    expect(later.state.rockIn).not.toBeNull();
  });

  it("undo restores the rock countdown exactly", () => {
    const { s } = autoplay(newGame(7), (x) => x.rockTargets.length > 0, firstSafe);
    const back = undo(step(s, firstSafe).state)!;
    expect([back.rockIn, back.rockTargets, back.board]).toEqual([s.rockIn, s.rockTargets, s.board]);
  });
});

describe("game", () => {
  it("rejects moves on taken cells and ends when the board fills up", () => {
    const r = playMove(newGame(7), 0)!;
    expect(playMove(r.state, 0)).toBeNull();
    const { s } = autoplay(newGame(99), () => false);
    expect(s.over).toBe(true);
    expect(isFull(s.board)).toBe(true);
  });

  it("undo restores the exact previous state, once per game", () => {
    const g0 = newGame(20261209);
    const g1 = playMove(g0, 3)!.state;
    expect(canUndo(g1)).toBe(true);
    const back = undo(g1)!;
    expect([back.board, back.current, back.next, back.rng, back.score]).toEqual([g0.board, g0.current, g0.next, g0.rng, g0.score]);
    expect(playMove(back, 3)!.state.board).toEqual(g1.board);
    expect(canUndo(playMove(back, 3)!.state)).toBe(false);
  });

  it("Combo multiplies points on back-to-back merging moves and resets on a miss", () => {
    expect([1, 2, 3, 4, 5, 9].map(comboMultiplier)).toEqual([1, 1.5, 2, 2.5, 3, 3]);
    let s = at(2, [".1.1.", ".....", ".1.1.", ".....", ".1.1."], { current: 1, next: 1 });
    const m1 = playMove(s, 2)!;
    expect([m1.state.streak, m1.multiplier]).toEqual([1, 1]);
    s = { ...m1.state, current: 1 };
    const m2 = playMove(s, 12)!;
    expect([m2.state.streak, m2.multiplier, m2.points]).toEqual([2, 1.5, Math.round(m2.basePoints * 1.5)]);
    const miss = playMove({ ...m2.state, current: 3 }, 0)!;
    expect([miss.state.streak, miss.points]).toEqual([0, 0]);
  });

  it("reports a phase change exactly when the phase changes", () => {
    let s = newGame(31);
    let changes = 0;
    let last = phaseOf(s);
    while (!s.over && s.moves < 120) {
      const r = step(s, firstSafe);
      expect(r.phaseChanged).toBe(r.phase !== last);
      if (r.phaseChanged) changes++;
      last = r.phase;
      s = r.state;
    }
    expect(changes).toBeGreaterThan(2);
  });

  it("numbers daily puzzles from launch day and counts day streaks", () => {
    expect(dailyNumber(new Date(2026, 11, 1))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 9, 22))).toBe(9);
    expect(dailySeed(new Date(2026, 11, 9, 8))).toBe(dailySeed(new Date(2026, 11, 9, 23)));
    expect(dayStreak([], 10)).toBe(0);
    expect(dayStreak([8, 9, 10], 10)).toBe(3);
    expect(dayStreak([8, 9], 10)).toBe(2);
    expect(dayStreak([7, 8], 10)).toBe(0);
  });
});

describe("Fever", () => {
  const three = [".1.1.", ".....", ".1.1.", ".....", ".1.1."];
  it("starts on the third merging move in a row, doubling points", () => {
    let s = at(2, three, { current: 1, next: 1 });
    const m1 = playMove(s, 2)!;
    s = { ...m1.state, current: 1 };
    const m2 = playMove(s, 12)!;
    expect([m1.feverStarted, m2.feverStarted, inFever(m2.state)]).toEqual([false, false, false]);
    s = { ...m2.state, current: 1 };
    const m3 = playMove(s, 22)!;
    expect(m3.feverStarted).toBe(true);
    expect(inFever(m3.state)).toBe(true);
    expect(m3.multiplier).toBe(comboMultiplier(FEVER_AT) * FEVER_MULTIPLIER);
    expect(m3.points).toBe(Math.round(m3.basePoints * comboMultiplier(FEVER_AT) * FEVER_MULTIPLIER));
    expect(m3.state.feverMoves).toBe(1);
  });

  it("ends on a move without a merge and reports what it was worth", () => {
    const s = at(2, emptyBoard(5), { current: 3, streak: FEVER_AT + 1, feverPoints: 640 });
    const miss = playMove(s, 0)!;
    expect([inFever(miss.state), miss.feverEnded, miss.state.feverPoints, miss.multiplier]).toEqual([false, 640, 0, 1]);
    const calm = playMove(at(2, emptyBoard(5), { current: 3 }), 0)!;
    expect(calm.feverEnded).toBeNull();
  });

  it("never touches the dealer", () => {
    const s = at(2, three, { current: 1, next: 2, streak: FEVER_AT });
    const plain = at(2, three, { current: 1, next: 2, streak: 0 });
    const a = playMove(s, 2)!.state;
    const b = playMove(plain, 2)!.state;
    expect([a.current, a.next, a.rng]).toEqual([b.current, b.next, b.rng]);
  });
});

describe("board growth and perks", () => {
  it("grows the board at the start of wave 1, then asks for a perk", () => {
    const { s, last } = autoplay(newGame(2024), (_x, r) => r.grew !== null, firstSafe);
    expect(last!.grew).toMatchObject({ from: 5, to: 6 });
    expect(sizeOf(s.board)).toBe(6);
    expect(s.perkOffer).toHaveLength(3);
    expect(new Set(s.perkOffer).size).toBe(3);
    expect(playMove(s, firstEmpty(s))).toBeNull(); // must pick a perk first
    const picked = choosePerk(s, s.perkOffer![1])!;
    expect(picked.perks).toEqual([s.perkOffer![1]]);
    expect(choosePerk(picked, "novaCore")).toBeNull();
    expect(playMove(picked, firstEmpty(picked))).not.toBeNull();
  });

  it("keeps every tile through growth", () => {
    // The move that deals wave 1's first tile grows the board.
    const r = playMove(at(waveStart(1), ["1....", ".2...", "..3..", "...4.", "....#"], { current: 5 }), 1)!;
    expect(r.grew).toMatchObject({ from: 5, to: 6 });
    expect(r.state.board.filter((v) => v !== 0).sort()).toEqual([1, 2, 3, 4, 5, ROCK].sort());
  });

  it("offers perks the player doesn't own, deterministically", () => {
    const [offer] = offerPerks(9, ["chainReactor", "novaCore"]);
    expect(offer).toHaveLength(3);
    for (const p of offer) expect(["chainReactor", "novaCore"]).not.toContain(p);
    expect(offerPerks(9, [])).toEqual(offerPerks(9, []));
    expect(offerPerks(9, PERK_IDS)[0]).toEqual([]);
  });
});

describe("tool charging", () => {
  // Placing a 1 at 12: two 1s merge into a 2 (smashing the rock below), which chains with the two 2s above.
  const chainBoard = ["..2..", "..2..", ".1.1.", "..#..", "....."];

  it("charges Swap per merge, Bomb per chain merge, Hammer per rock smashed", () => {
    const r = playMove(at(2, chainBoard, { current: 1 }), 12)!;
    expect(r.steps).toHaveLength(2);
    expect(r.state.charge).toEqual({ hammer: 1, bomb: 1, swap: 2 });
    expect(r.toolsGained).toEqual([]);
  });

  it("turns a full charge into a tool, and caps tools at the maximum", () => {
    const s = at(2, chainBoard, { current: 1, charge: { hammer: TOOL_COST.hammer - 1, bomb: TOOL_COST.bomb - 1, swap: 0 } });
    const r = playMove(s, 12)!;
    expect(r.toolsGained.sort()).toEqual(["bomb", "hammer"]);
    expect([r.state.tools.hammer, r.state.tools.bomb, r.state.charge.hammer, r.state.charge.bomb]).toEqual([1, 1, 0, 0]);
    const full = playMove({ ...s, tools: { hammer: MAX_TOOLS, bomb: MAX_TOOLS, swap: MAX_TOOLS } }, 12)!;
    expect(full.toolsGained).toEqual([]);
    expect(full.state.tools.hammer).toBe(MAX_TOOLS);
  });

  it("Chain Reactor and Rock Crusher double their tool's charge", () => {
    const r = playMove(at(2, chainBoard, { current: 1, perks: ["chainReactor", "rockCrusher"] }), 12)!;
    const total = (t: "bomb" | "hammer") => r.state.tools[t] * TOOL_COST[t] + r.state.charge[t];
    expect([total("bomb"), total("hammer")]).toEqual([2, 2]);
    expect(r.points).toBe(playMove(at(2, chainBoard, { current: 1 }), 12)!.points + ROCK_POINTS); // rocks score double
  });
});

describe("tools", () => {
  const tools = (h = 0, b = 0, s = 0) => ({ tools: { hammer: h, bomb: b, swap: s } });

  it("Hammer smashes a rock or tile, isn't a move, and can rescue a full board", () => {
    const full = at(5, Array(25).fill(2).map((v, i) => (i === 7 ? ROCK : v)), { over: true, ...tools(1) });
    const s = useHammer(full, 7)!;
    expect([s.board[7], s.tools.hammer, s.over, s.rocksSmashed, s.moves, s.dealt]).toEqual([0, 0, false, 1, full.moves, full.dealt]);
    expect(useHammer(s, 3)).toBeNull();
    expect(useHammer({ ...s, ...tools(1) }, 7)).toBeNull(); // empty square
  });

  it("Bomb clears a 3×3 area (smaller at edges) and isn't a move", () => {
    const full = at(5, Array(25).fill(2).map((v, i) => (i === 6 || i === 24 ? ROCK : v)), { over: true, ...tools(0, 1) });
    const s = useBomb(full, 12)!;
    expect(emptyCells(s.board)).toEqual([6, 7, 8, 11, 12, 13, 16, 17, 18]);
    expect([s.tools.bomb, s.over, s.rocksSmashed, s.moves]).toEqual([0, false, 1, full.moves]);
    expect(emptyCells(useBomb({ ...full, ...tools(0, 1) }, 0)!.board)).toEqual([0, 1, 5, 6]);
    expect(useBomb(at(5, emptyBoard(5), tools(0, 1)), 12)).toBeNull();
  });

  it("Swap trades two neighbouring squares and never touches rocks or the dealer", () => {
    const s0 = at(5, ["12#..", "3....", ".....", ".....", "....."], tools(0, 0, 1));
    const r = useSwap(s0, 0, 1)!;
    expect(r.state.board.slice(0, 2)).toEqual([2, 1]);
    expect([r.state.tools.swap, r.state.rng, r.state.current, r.state.dealt]).toEqual([0, s0.rng, s0.current, s0.dealt]);
    expect(useSwap(s0, 0, 6)).toBeNull(); // diagonal
    expect(useSwap(s0, 1, 2)).toBeNull(); // rock
    expect(useSwap(s0, 3, 4)).toBeNull(); // two empty squares
    expect(useSwap(s0, 0, 2)).toBeNull(); // not neighbours
    expect(useSwap(at(5, s0.board, tools()), 0, 1)).toBeNull(); // no swaps
    const slide = useSwap(s0, 5, 10)!; // a tile can slide into an empty neighbour
    expect([slide.state.board[5], slide.state.board[10]]).toEqual([0, 3]);
  });

  it("a swap that lines up three merges straight away", () => {
    const s0 = at(5, ["11.1.", ".....", ".....", ".....", "....."], tools(0, 0, 1));
    const r = useSwap(s0, 2, 3)!;
    expect(r.steps).toHaveLength(1);
    expect(r.state.board[2]).toBe(2);
    expect(r.state.score).toBe(s0.score + r.points);
  });
});

describe("Supernova", () => {
  it("charges from merges, with big bonuses for chains and Combos", () => {
    const chain = playMove(at(2, ["..2..", "..2..", ".1.1.", ".....", "....."], { current: 1, streak: 2 }), 12)!;
    // Two merges (+2), one of them a chain (+2), a 3-move Combo (+2): and that Combo starts Fever (×2).
    expect(chain.state.nova).toBe((2 + 2 + 2) * 2);
    const plain = playMove(at(2, [".....", ".....", ".1.1.", ".....", "....."], { current: 1 }), 12)!;
    expect(plain.state.nova).toBe(1);
    const miss = playMove(at(2, emptyBoard(5), { current: 1 }), 12)!;
    expect(miss.state.nova).toBe(0);
    const core = playMove(at(2, ["..2..", "..2..", ".1.1.", ".....", "....."], { current: 1, streak: 2, perks: ["novaCore"] }), 12)!;
    expect(core.state.nova).toBe(18);
  });

  it("clears the whole board, scores every tile, and costs more each time", () => {
    const pic = ["12...", ".3#..", ".....", ".....", "....4"];
    expect(useNova(at(5, pic, { nova: NOVA_FIRST_COST - 1 }))).toBeNull();
    const s0 = at(5, pic, { nova: NOVA_FIRST_COST, score: 100 });
    expect(canNova(s0)).toBe(true);
    const r = useNova(s0)!;
    const expected = (1 + 4 + 9 + 16) * NOVA_TILE_POINTS + ROCK_POINTS;
    expect(novaPoints(s0.board)).toBe(expected);
    expect([r.points, r.state.score, r.state.board.every((v) => v === 0)]).toEqual([expected, 100 + expected, true]);
    expect([r.state.nova, r.state.novaCost, r.state.novasUsed, r.state.dealt]).toEqual([0, NOVA_FIRST_COST + NOVA_COST_STEP, 1, s0.dealt]);
    expect(canNova({ ...r.state, nova: 99 })).toBe(false); // nothing left to clear
  });

  it("Second Wind fires a free Supernova once when the board fills", () => {
    const nearlyFull = Array(25).fill(0).map((_, i) => (i === 0 ? 0 : (i % 4) + 1 === 1 ? 5 : (i % 4) + 1));
    const s0 = at(2, nearlyFull, { current: 1, perks: ["secondWind"] });
    const r = playMove(s0, 0)!;
    expect(isFull(r.state.board)).toBe(false);
    expect([r.secondWind, r.state.over, r.state.secondWindUsed]).toEqual([true, false, true]);
    const again = playMove({ ...s0, secondWindUsed: true }, 0)!;
    expect([again.secondWind, again.state.over]).toEqual([false, true]);
  });
});

describe("daily puzzle", () => {
  const replay = (p: Puzzle, moves: number[]) => {
    let s = startPuzzle(p);
    for (const m of moves) s = puzzleMove(s, m)!.state;
    return s;
  };
  const puzzles = [0, 1, 2].map((tier) => generatePuzzle(20261210 + tier, tier as 0 | 1 | 2));

  it("is the same for everyone on a date and different the next day", () => {
    expect(generatePuzzle(20261210, 1)).toEqual(generatePuzzle(20261210, 1));
    expect(generatePuzzle(20261211, 1).board).not.toEqual(generatePuzzle(20261210, 1).board);
  });

  it("is always solvable: its known solution solves it in par moves", () => {
    for (const p of puzzles) {
      expect(p.goals.some((g) => !goalMet(g, p.board, []))).toBe(true);
      expect(p.solution).toHaveLength(p.par);
      const s = replay(p, p.solution);
      expect(s.solved).toBe(true);
      expect(s.step).toBe(p.par);
    }
  });

  it("gets harder through the week", () => {
    expect([tierFor(new Date(2026, 11, 7)), tierFor(new Date(2026, 11, 9)), tierFor(new Date(2026, 11, 12)), tierFor(new Date(2026, 11, 13))]).toEqual([0, 1, 2, 2]);
    expect(puzzles[0].par).toBeLessThanOrEqual(4);
    expect(puzzles[2].par).toBeGreaterThanOrEqual(5);
  });

  it("gives stars by moves, allows free undo, and fails when tiles run out", () => {
    expect([starsFor(5, 4), starsFor(5, 5), starsFor(5, 7), starsFor(5, 8)]).toEqual([3, 3, 2, 1]);
    const p = puzzles[1];
    const s1 = puzzleMove(startPuzzle(p), p.solution[0])!.state;
    const back = puzzleUndo(s1)!;
    expect([back.board, back.step]).toEqual([p.board, 0]);
    expect(puzzleMove(s1, p.solution[0])).toBeNull(); // square taken
    const tiny: Puzzle = { ...p, queue: [p.queue[0]] };
    const wasted = puzzleMove(startPuzzle(tiny), p.board.indexOf(0))!.state;
    if (!wasted.solved) expect(wasted.failed).toBe(true);
  });

  it("hints a move that still leads to a solution", () => {
    const p = puzzles[1];
    let s = startPuzzle(p);
    for (let guard = 0; guard < p.queue.length && !s.solved; guard++) {
      const h = puzzleHint(s);
      expect(h).not.toBeNull();
      s = puzzleMove(s, h!)!.state;
    }
    expect(s.solved).toBe(true);
    expect(solve(p.board, p.queue, p.goals)).not.toBeNull();
  });
});

describe("journey levels", () => {
  const levels = builtLevels as Puzzle[];
  const replay = (p: Puzzle, moves: number[]) => {
    let st = startPuzzle(p);
    for (const m of moves) st = puzzleMove(st, m)!.state;
    return st;
  };

  it("star zones: the first par tiles are the 3-star budget, every level has a spare zone, zones match starsFor", () => {
    expect(starZones(2, 5)).toEqual([3, 3, 2, 2, 1]);
    levels.forEach((p, i) => {
      const z = starZones(p.par, p.queue.length);
      expect(z.filter((s) => s === 3).length, `level ${i + 1}`).toBe(p.par);
      expect(z.some((s) => s < 3), `level ${i + 1}`).toBe(true);
      z.forEach((s, k) => expect(s).toBe(starsFor(p.par, k + 1)));
      for (let k = 1; k < z.length; k++) expect(z[k]).toBeLessThanOrEqual(z[k - 1]); // zones never go back up
    });
  });

  it("goal progress tells the truth: one move short of the par line, open goals are short, reached goals are full", () => {
    levels.forEach((p, i) => {
      const st = replay(p, p.solution.slice(0, -1));
      expect(st.solved, `level ${i + 1}`).toBe(false);
      p.goals.forEach((_, gi) => {
        const pr = goalProgress(st, gi);
        if (st.done[gi]) expect(pr.left).toBe(0);
        else expect(pr.left, `level ${i + 1} goal ${gi}`).toBeGreaterThan(0);
        expect(pr.have).toBeLessThanOrEqual(pr.need);
      });
      const solved = replay(p, p.solution);
      p.goals.forEach((_, gi) => expect(goalProgress(solved, gi).left).toBe(0));
      expect(soClose(solved)).toBe(false); // a solved level is not "so close"
    });
  });

  it("so close: level 2 after its first move is two tiles short of a 4, not close", () => {
    const st = replay(levels[1], [levels[1].solution[0]]);
    expect(goalProgress(st, 0)).toEqual({ have: 2, need: 4, left: 2 });
    expect(soClose(st)).toBe(false);
  });

  it("Clear to one: progress counts tiles cleared, and a level's goals are what its world teaches", () => {
    const clear = levels.findIndex((p) => p.goals.some((g) => g.kind === "clear"));
    const st = startPuzzle(levels[clear]);
    const tiles = levels[clear].board.filter((v) => v > 0).length;
    expect(goalProgress(st, levels[clear].goals.findIndex((g) => g.kind === "clear"))).toEqual({ have: 0, need: tiles - 1, left: tiles - 1 });
    // worlds 1-5 no longer use the hard-to-read chain goal
    levels.slice(0, 50).forEach((p, i) => expect(p.goals.some((g) => g.kind === "chain"), `level ${i + 1}`).toBe(false));
    // glow levels light pictures; Stone Wall has numbered rocks; Rooms has walls inside the board
    expect(levels.slice(20, 30).every((p) => p.goals.some((g) => g.kind === "glow") && (p.glow ?? []).length >= 4)).toBe(true);
    expect(levels.slice(30, 40).some((p) => p.board.includes(ROCK2))).toBe(true);
    expect(levels.slice(40, 50).every((p) => p.board.some((v, c) => v === VOID && c % 5 > 0 && c % 5 < 4 && c > 4 && c < 20) || p.board.includes(VOID))).toBe(true);
  });

  it("so close: a tile dealt onto the board doesn't count as being one step from the goal", () => {
    // the first "Make a N" level that starts with an N-1 on the board
    const p = levels.find((l) => l.goals.length === 1 && l.goals[0].kind === "make" && l.board.includes(l.goals[0].tile - 1))!;
    const need = p.goals[0].kind === "make" ? p.goals[0].tile : 0;
    const st = startPuzzle(p);
    expect(goalProgress(st, 0)).toEqual({ have: 0, need, left: need });
    expect(soClose(st)).toBe(false);
  });

  it("design: every board is composed: symmetric about a mirror line, a half turn or a diagonal, or a glow picture", () => {
    levels.forEach((p, i) => {
      const n = Math.round(Math.sqrt(p.board.length));
      const maps = [
        (r: number, c: number) => r * n + (n - 1 - c),
        (r: number, c: number) => (n - 1 - r) * n + c,
        (r: number, c: number) => (n - 1 - r) * n + (n - 1 - c),
        (r: number, c: number) => c * n + r,
        (r: number, c: number) => (n - 1 - c) * n + (n - 1 - r),
      ];
      const symmetric = maps.some((f) => p.board.every((v, k) => p.board[f(Math.floor(k / n), k % n)] === v));
      // a glow level may instead draw one connected picture (the stairs)
      const glow = p.glow ?? [];
      const seen = new Set(glow.slice(0, 1));
      for (let grew = true; grew; ) {
        grew = false;
        for (const c of glow) if (!seen.has(c) && neighbors(c, n).some((m) => seen.has(m))) { seen.add(c); grew = true; }
      }
      const picture = glow.length >= 4 && seen.size === glow.length;
      expect(symmetric || picture, `level ${i + 1}`).toBe(true);
    });
  });

  it("design: every tile on the board has a job in the par line (at most one symmetric decoy, never in worlds 1-2)", () => {
    levels.forEach((p, i) => {
      let st = startPuzzle(p);
      const start = p.board.map((v) => v > 0);
      const touched = p.board.map(() => false);
      for (const m of p.solution) {
        const before = st.board.slice();
        st = puzzleMove(st, m)!.state;
        st.board.forEach((v, k) => { if (v !== before[k]) touched[k] = true; });
      }
      const idle = start.filter((s, k) => s && !touched[k]).length;
      expect(idle, `level ${i + 1}`).toBeLessThanOrEqual(i < 2 * LEVELS_PER_WORLD ? 0 : 4);
    });
  });

  it("ships every level up to the total", () => {
    expect(levels).toHaveLength(TOTAL_LEVELS);
  });

  it("every level: solvable in exactly par, the same puzzle every time", () => {
    levels.forEach((p, i) => {
      const s = replay(p, p.solution);
      expect(s.solved, `level ${i + 1}`).toBe(true);
      expect(s.step, `level ${i + 1}`).toBe(p.par);
      expect(startPuzzle(p).board).toEqual(p.board); // replays start from the same board
    });
  });

  it("design rule: every tile in the par solution takes part in a merge", () => {
    levels.forEach((p, i) => expect(auditSolution(p, p.solution).parked, `level ${i + 1}`).toBe(0));
  });

  it("design rule: no level can be finished in one move, none is shorter than its par", () => {
    levels.forEach((p, i) => {
      expect(solve(p.board, p.queue.slice(0, 1), p.goals, 0, 300), `level ${i + 1}`).toBeNull();
    });
    // A deeper check on a sample (the full check runs when levels are built).
    for (const i of [0, 4, 18, 37, 58, 99, 150, 199]) {
      const p = levels[i];
      expect(solve(p.board, p.queue.slice(0, p.par - 1), p.goals, 0, 300), `level ${i + 1}`).toBeNull();
    }
  });

  it("design rule: Super Hard levels and victory laps end with a chain", () => {
    levels.forEach((p, i) => {
      const slot = slotOf(i + 1);
      const hand = HANDMADE.some((h) => h.level === i + 1);
      if ((slot === "superhard" || slot === "victory") && !hand) expect(auditSolution(p, p.solution).finale, `level ${i + 1}`).toBeGreaterThanOrEqual(2);
    });
  });

  it("follows each world's rhythm: one Hard level in world 1, more from world 2, Super Hard from world 3", () => {
    // World 1 builds up to one Hard level (9), so the start isn't a long flat stretch (Loai, Dec 14).
    expect(Array.from({ length: 10 }, (_, k) => labelOf(k + 1))).toEqual([...Array(8).fill("normal"), "hard", "normal"]);
    expect(labelOf(15)).toBe("hard");
    expect(labelOf(19)).toBe("hard");
    expect(labelOf(29)).toBe("superhard");
    expect(slotOf(26)).toBe("breather");
    expect(slotOf(30)).toBe("victory");
    levels.forEach((p, i) => expect(p.label).toBe(labelOf(i + 1)));
    // Difficulty targets drop through a world, and the breather after a Hard level is easy again.
    expect(levelPlan(35).target).toBeLessThan(levelPlan(32).target);
    expect(levelPlan(36).target).toBeGreaterThan(levelPlan(35).target);
  });

  it("uses the world's goals and board size", () => {
    levels.forEach((p, i) => {
      const plan = levelPlan(i + 1);
      const hand = HANDMADE.some((h) => h.level === i + 1);
      if (!hand) expect(p.board.length, `level ${i + 1}`).toBe(plan.size * plan.size);
      plan.kinds.forEach((k, gi) => k && expect(p.goals[gi].kind, `level ${i + 1}`).toBe(k));
    });
    expect(worldOf(1).name).toBe("First Merges");
    expect(worldOf(LEVELS_PER_WORLD + 1).name).toBe("Rock Garden");
    expect(worldOf(200).name).toMatch(/^Summit/);
  });

  it("hand-made levels are the shipped ones", () => {
    for (const h of HANDMADE) expect(levels[h.level - 1].queue).toEqual(h.queue);
  });

  it("opens levels one at a time and counts stars", () => {
    expect(isOpen([], 1)).toBe(true);
    expect(isOpen([], 2)).toBe(false);
    expect(isOpen([3, 1], 3)).toBe(true);
    expect(isOpen(Array(TOTAL_LEVELS).fill(3), TOTAL_LEVELS + 1)).toBe(false);
    expect(journeyProgress([3, 2, 0, 1])).toEqual({ total: 6, next: 3 });
  });

  it("needs every goal of a two-goal level, in any order", () => {
    const goals = [{ kind: "rocks" as const }, { kind: "make" as const, tile: 4 }];
    const rocky = board([".....", ".#...", ".....", ".....", "....."]);
    expect(markGoals(goals, [false, false], rocky, [])).toEqual([false, false]);
    const done1 = markGoals(goals, [false, false], board(["4....", ".#...", ".....", ".....", "....."]), []);
    expect(done1).toEqual([false, true]);
    expect(markGoals(goals, done1, emptyBoard(5), [])).toEqual([true, true]);
  });

  it("holes in shaped boards are never filled, merged or smashed", () => {
    const b = [...board(["1.1..", ".....", ".....", ".....", "....."])];
    b[1] = VOID;
    expect(() => placeAndResolve(b, 1, 1)).toThrow();
    const r = placeAndResolve(b, 6, 1); // below the hole: 1s at 0 and 2 aren't touching 6
    expect(r.steps).toHaveLength(0);
    expect(r.board[1]).toBe(VOID);
    expect(emptyCells(b)).not.toContain(1);
  });
});

describe("hearts", () => {
  const t0 = 1_000_000;
  it("starts full, and failing costs a heart that refills over time", () => {
    const full = fullLives(t0);
    expect(settle(full, t0 + 10 * REFILL_MS).count).toBe(MAX_LIVES);
    const one = spendLife(full, t0)!;
    expect(one.count).toBe(MAX_LIVES - 1);
    expect(nextHeartIn(one, t0 + 1000)).toBe(REFILL_MS - 1000);
    expect(settle(one, t0 + REFILL_MS).count).toBe(MAX_LIVES);
  });

  it("refills one heart per period, keeping partial progress", () => {
    let l = fullLives(t0);
    for (let k = 0; k < MAX_LIVES; k++) l = spendLife(l, t0)!;
    expect(l.count).toBe(0);
    expect(spendLife(l, t0)).toBeNull();
    const later = settle(l, t0 + 2.5 * REFILL_MS);
    expect(later.count).toBe(2);
    expect(nextHeartIn(l, t0 + 2.5 * REFILL_MS)).toBe(REFILL_MS / 2);
  });

  it("ads and chests add hearts, never above the maximum", () => {
    const l = spendLife(fullLives(t0), t0)!;
    expect(gainLives(l, t0, 1).count).toBe(MAX_LIVES);
    expect(gainLives(l, t0, 5).count).toBe(MAX_LIVES);
  });
});

describe("star chests", () => {
  it("Hard levels count double and Super Hard triple toward chests", () => {
    expect(chestStars([3, 3, 3], ["normal", "hard", "superhard"])).toBe(3 + 6 + 9);
    expect(chestStars([2, 0], ["normal", "hard"])).toBe(2);
  });

  it("opens a chest every 30 chest stars, with a fixed reward cycle", () => {
    expect(chestProgress(CHEST_STARS * 2 + 7)).toEqual({ earned: 2, into: 7 });
    expect(chestReward(1)).toEqual({ hints: 2, hearts: 1, theme: null });
    expect(chestReward(2).theme).toBe(THEMES[1]);
    expect(chestReward(4).theme).toBe(THEMES[2]);
    expect(chestReward(99).theme).toBeNull();
  });
});

describe("share text", () => {
  it("Endless shows score, top tile, chain, rocks and Supernovas", () => {
    const s: GameState = { ...newGame(1), score: 1230, topTile: 5, longestChain: 3, rocksSmashed: 4, novasUsed: 2 };
    const text = shareEndless(s);
    for (const bit of ["Endless", "Score 1230", "×3", "4 rocks", "2 Supernovas"]) expect(text).toContain(bit);
  });

  it("Daily shows stars, goal and par without spoilers", () => {
    const text = shareDaily({ goals: [{ kind: "rocks" }], par: 5, moves: 5, stars: 3, attempts: 2, usedHint: false }, new Date(2026, 11, 9), { dayStreak: 4 });
    for (const bit of ["Daily #9", "⭐⭐⭐", "Smash every rock", "par 5", "2 tries", "4 days in a row"]) expect(text).toContain(bit);
    expect(shareLevel(12, "Rock Garden", 2, 6, 5, { totalStars: 30 })).toContain("Level 12 ⭐⭐☆");
    expect(shareDaily({ goals: [{ kind: "make", tile: 5 }], par: 4, moves: null, stars: 0, attempts: 3, usedHint: true }, new Date(2026, 11, 9))).toContain("Not solved");
  });
});

describe("difficulty curve", () => {
  it("the early levels have a 3-star target per slot, and it follows the rhythm", () => {
    for (let level = 1; level <= TOTAL_LEVELS; level++) {
      const t3 = levelPlan(level).target3;
      if (level > STAR_TUNED_UNTIL) { expect(t3).toBe(-1); continue; }
      expect(t3).toBeGreaterThan(0);
      expect(t3).toBeLessThanOrEqual(levelPlan(level).target);
    }
    // breathers and victory laps are easier to 3-star than the medium levels around them
    for (let w = 0; w < STAR_TUNED_UNTIL / LEVELS_PER_WORLD; w++) {
      const at = (i: number) => levelPlan(w * LEVELS_PER_WORLD + i).target3;
      expect(at(6)).toBeGreaterThan(at(7));
      expect(at(10)).toBeGreaterThan(at(9));
    }
  });
});
