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
  ROCK_POINTS,
  rockOrder,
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
import { generatePuzzle, goalMet, markGoals, puzzleHint, puzzleMove, puzzleUndo, solve, starsFor, startPuzzle, tierFor, type Puzzle } from "../src/engine/puzzle";
import { BUILT_LEVELS, generateLevel, isOpen, journeyProgress, LEVELS_PER_WORLD, levelSpec, worldOf } from "../src/engine/journey";
import builtLevels from "../src/engine/levels.json";
import { nextRandom } from "../src/engine/rng";
import { shareDaily, shareEndless, shareLevel } from "../src/engine/share";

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

describe("journey", () => {
  const replay = (p: Puzzle, moves: number[]) => {
    let s = startPuzzle(p);
    for (const m of moves) s = puzzleMove(s, m)!.state;
    return s;
  };

  it("ships the first levels pre-built, and they match the generator", () => {
    const levels = builtLevels as Puzzle[];
    expect(levels.length).toBeGreaterThanOrEqual(BUILT_LEVELS);
    for (const L of [1, 2, 11, 37]) expect(levels[L - 1]).toEqual(generateLevel(L));
  });

  it("every shipped level is solvable by its known solution, with the world's goals", () => {
    (builtLevels as Puzzle[]).forEach((p, i) => {
      const L = i + 1;
      const s = replay(p, p.solution);
      expect(s.solved, `level ${L}`).toBe(true);
      expect(s.step).toBe(p.par);
      const spec = levelSpec(L);
      expect(p.board.length).toBe(spec.size * spec.size);
      spec.kinds.forEach((k, gi) => k && expect(p.goals[gi].kind, `level ${L}`).toBe(k));
    });
  });

  it("groups levels into worlds that each add one idea", () => {
    expect(worldOf(1).name).toBe("First Merges");
    expect(worldOf(LEVELS_PER_WORLD).index).toBe(0);
    expect(worldOf(LEVELS_PER_WORLD + 1).name).toBe("Rock Garden");
    expect(levelSpec(35).size).toBe(6);
    expect(levelSpec(45).kinds).toHaveLength(2);
    expect(worldOf(200).name).toMatch(/^Summit/);
    // Difficulty climbs through each world.
    expect(levelSpec(10).par[0]).toBeGreaterThan(levelSpec(1).par[0]);
  });

  it("opens levels one at a time and counts stars", () => {
    expect(isOpen([], 1)).toBe(true);
    expect(isOpen([], 2)).toBe(false);
    expect(isOpen([3, 1], 3)).toBe(true);
    expect(journeyProgress([3, 2, 0, 1])).toEqual({ total: 6, next: 3 });
  });

  it("needs every goal of a two-goal level, in any order", () => {
    const goals = [{ kind: "rocks" as const }, { kind: "make" as const, tile: 4 }];
    const rocky = board([".....", ".#...", ".....", ".....", "....."]);
    expect(markGoals(goals, [false, false], rocky, [])).toEqual([false, false]);
    const done1 = markGoals(goals, [false, false], board(["4....", ".#...", ".....", ".....", "....."]), []);
    expect(done1).toEqual([false, true]);
    expect(markGoals(goals, done1, emptyBoard(5), [])).toEqual([true, true]); // the 4 is gone, but it was made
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
