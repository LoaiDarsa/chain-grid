import { connectedGroup, emptyBoard, isRock, MIN_GROUP, neighbors, placeAndResolve, ROCK, ROCK2, sizeOf, type Board, type MergeStep } from "./board";
import { nextRandom, type RngState } from "./rng";

/**
 * Puzzles (the Daily puzzle and Journey levels): a crafted board, a known
 * queue of tiles and one or two goals.
 * Same for everyone on a given date. No rocks fall and no luck is involved:
 * you can see every tile you will get, so it's a pure brain teaser.
 *
 * Each day's puzzle is built from the date seed, then checked by a solver.
 * Only puzzles the solver can finish (in a number of moves that suits the
 * day's difficulty) are published, so every daily is solvable. The solver's
 * move count is "par": match it for 3 stars.
 */
export type PuzzleGoal =
  | { kind: "rocks" }
  | { kind: "make"; tile: number }
  /** Older levels only: a chain of `length` merges in one move. New levels use "clear" instead (Loai: clearer). */
  | { kind: "chain"; length: number }
  /** Finish with a single tile on the board. */
  | { kind: "clear" }
  /** Light every glowing square (Puzzle.glow): a merge lights the glowing squares its tiles sit on. */
  | { kind: "glow" }
  /** An order: make `count` tiles of `tile` (every merge that makes one counts, chains included). */
  | { kind: "order"; tile: number; count: number };
export type GoalKind = PuzzleGoal["kind"];

export interface Puzzle {
  seed: number;
  /** 0 = gentle, 1 = medium, 2 = tough (for the label). */
  tier: 0 | 1 | 2;
  board: Board;
  queue: number[];
  /** Every goal must be reached (in any order) to solve the puzzle. */
  goals: PuzzleGoal[];
  par: number;
  /** One known solution (cells to place on, in order). */
  solution: number[];
  /** Journey only: Hard / Super Hard levels are marked on the map and pay more. */
  label?: "normal" | "hard" | "superhard";
  /** Glowing squares (cells) for the "glow" goal. */
  glow?: number[];
  /**
   * Journey levels (Dec 15 "long levels"): the queue is the move limit, but only the next `view` tiles are shown
   * (the current one included). Undefined = the whole queue is shown (the Daily puzzle).
   */
  view?: number;
  /** Most moves for 2 stars (default par + 2). `par` is the most moves for 3 stars. */
  star2?: number;
  /**
   * Tidy-board stars (Journey, Dec 16): stars count the tiles you leave on the board when you win, not your moves.
   * [most tiles left for 3 stars, most for 2 stars]. Every tile you place counts: a dumped tile costs a star.
   */
  tidy?: [number, number];
  /** Guided first levels: for move k, the square a pointing hand shows and one short line. Only that square works. */
  guide?: GuideStep[];
}

export interface GuideStep {
  at: number;
  text: string;
}

/** What kind of puzzle to build. */
export interface PuzzleSpec {
  size: number;
  /** Goal kinds, in order; null = pick one from the rng. */
  kinds: (GoalKind | null)[];
  /** Accepted range for par (the fewest moves the solver finds). */
  par: [number, number];
  queue: number;
  /** Start tiles are 1..maxStart. */
  maxStart: number;
  density: number;
  /** Rocks on the board (more when a goal is to smash them). */
  rocks: number;
  chain: number;
  tier: 0 | 1 | 2;
}

export const PUZZLE_SIZE = 5;
const PAR_BAND: Record<0 | 1 | 2, [number, number]> = { 0: [3, 4], 1: [4, 6], 2: [5, 8] };

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six"];

export function goalText(goal: PuzzleGoal): string {
  if (goal.kind === "rocks") return "Smash every rock";
  if (goal.kind === "make") return `Make a ${goal.tile}`;
  if (goal.kind === "clear") return "Clear to one tile";
  if (goal.kind === "glow") return "Light every glowing square";
  if (goal.kind === "order") return `Make ${NUMBER_WORDS[goal.count] ?? goal.count} ${goal.tile}s`;
  return `Chain ${goal.length} merges in one move`;
}
export const goalsText = (goals: PuzzleGoal[]) => goals.map(goalText).join(" + ");

/** Tiles (numbers) on a board, not rocks or empty squares. */
export const tilesOn = (board: Board) => board.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
/** Hits still needed to clear every rock (a numbered rock needs two). */
export const rockHits = (board: Board) => board.reduce((n, v) => n + (v === ROCK ? 1 : v === ROCK2 ? 2 : 0), 0);
const bits = (x: number) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};

/**
 * Per-goal running tally that a goal can't read off the board: for "glow" a bitmask of lit squares
 * (bit k = glow[k]), for "order" how many of the tile were made. Other goals keep 0.
 */
export function advanceTally(goals: PuzzleGoal[], tally: number[], steps: MergeStep[], glow: readonly number[] = []): number[] {
  return goals.map((g, i) => {
    if (g.kind === "glow") {
      let lit = tally[i];
      for (const st of steps) for (const c of st.group) { const k = glow.indexOf(c); if (k >= 0) lit |= 1 << k; }
      return lit;
    }
    if (g.kind === "order") return tally[i] + steps.filter((st) => st.to === g.tile).length;
    return tally[i];
  });
}

/** Mark the goals this move reached. Every goal stays reached once reached. */
export function markGoals(goals: PuzzleGoal[], done: boolean[], board: Board, steps: MergeStep[], tally: number[] = goals.map(() => 0), glowCount = 0): boolean[] {
  return goals.map((g, i) => done[i] || goalMet(g, board, steps, tally[i], glowCount));
}

/** Did this move (with these merge steps, and the goal's tally after it) reach the goal? */
export function goalMet(goal: PuzzleGoal, board: Board, steps: MergeStep[], tally = 0, glowCount = 0): boolean {
  if (goal.kind === "rocks") return !board.some(isRock);
  if (goal.kind === "make") return board.some((v) => v >= goal.tile) || steps.some((s) => s.to >= goal.tile);
  if (goal.kind === "clear") return tilesOn(board) <= 1;
  if (goal.kind === "glow") return glowCount > 0 && tally === (1 << glowCount) - 1;
  if (goal.kind === "order") return tally >= goal.count;
  return steps.length >= goal.length;
}

/** Stars for a solve: 3 at or under par, 2 within par+2, otherwise 1. */
export function starsFor(par: number, moves: number, star2 = par + 2): 1 | 2 | 3 {
  return moves <= par ? 3 : moves <= star2 ? 2 : 1;
}

/** Stars for a solve of this puzzle in `moves` moves, leaving `board` (tidy levels count the tiles left on it). */
export function puzzleStars(p: Pick<Puzzle, "par" | "star2" | "tidy">, moves: number, board?: Board): 1 | 2 | 3 {
  if (p.tidy && board) {
    const left = tilesOn(board);
    return left <= p.tidy[0] ? 3 : left <= p.tidy[1] ? 2 : 1;
  }
  return starsFor(p.par, moves, p.star2);
}

/** The guided step for the next move, if this level guides it. */
export const guideStep = (state: PuzzleState): GuideStep | null => state.puzzle.guide?.[state.step] ?? null;

/**
 * The star zone of every tile in a queue: placing tile k (0-based) means k + 1 moves,
 * so tile k sits in the zone `starsFor(par, k + 1)`. The UI groups the queue by zone so
 * players can see which tiles are their 3-star budget and which are spare.
 */
export function starZones(par: number, queueLength: number): (1 | 2 | 3)[] {
  return Array.from({ length: queueLength }, (_, k) => starsFor(par, k + 1));
}

// ---------- Solver (beam search, deterministic) ----------

function pairs(board: Board): number {
  const n = sizeOf(board);
  let k = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] <= 0) continue;
    for (const j of neighbors(i, n)) if (j > i && board[j] === board[i]) k++;
  }
  return k;
}

function heuristic(goals: PuzzleGoal[], done: boolean[], board: Board, tally: number[]): number {
  const n = sizeOf(board);
  let h = pairs(board) * 4 + board.filter((v) => v === 0).length;
  goals.forEach((goal, gi) => {
    if (done[gi]) {
      h += 400;
      return;
    }
    if (goal.kind === "rocks") {
      h -= rockHits(board) * 60;
      // Room next to a rock means a merging tile can sit there and smash it.
      for (let i = 0; i < board.length; i++) {
        if (!isRock(board[i])) continue;
        for (const j of neighbors(i, n)) if (board[j] === 0) h += 1;
      }
    } else if (goal.kind === "make") {
      const top = Math.max(...board);
      h += top * 40 + board.filter((v) => v === top).length * 15;
    } else if (goal.kind === "clear") h -= tilesOn(board) * 25;
    else if (goal.kind === "glow") h += bits(tally[gi]) * 60;
    else if (goal.kind === "order") h += tally[gi] * 80;
  });
  return h;
}

/**
 * Find the fewest moves (as far as a beam of `width` can see) that reach all
 * goals from `board`, using the queue from index `from`, with `done` goals
 * already reached. Returns the cells to play, or null if none was found.
 */
export function solve(
  board: Board,
  queue: readonly number[],
  goals: PuzzleGoal[],
  from = 0,
  width = 160,
  done: boolean[] = goals.map(() => false),
  tally: number[] = goals.map(() => 0),
  glow: readonly number[] = [],
): number[] | null {
  type S = { board: Board; path: number[]; done: boolean[]; tally: number[] };
  let beam: S[] = [{ board, path: [], done, tally }];
  for (let q = from; q < queue.length; q++) {
    const seen = new Set<string>();
    const next: (S & { h: number })[] = [];
    for (const st of beam) {
      for (let at = 0; at < st.board.length; at++) {
        if (st.board[at] !== 0) continue;
        const r = placeAndResolve(st.board, at, queue[q]);
        const path = [...st.path, at];
        const t = advanceTally(goals, st.tally, r.steps, glow);
        const nd = markGoals(goals, st.done, r.board, r.steps, t, glow.length);
        if (nd.every(Boolean)) return path;
        if (!r.board.includes(0)) continue;
        const key = r.board.join(",") + nd.map(Number).join("") + t.join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ board: r.board, path, done: nd, tally: t, h: heuristic(goals, nd, r.board, t) });
      }
    }
    if (!next.length) return null;
    next.sort((a, b) => b.h - a.h);
    beam = next.slice(0, width);
  }
  return null;
}

/** Solve a whole puzzle (with its glowing squares) from the start. */
export const solvePuzzle = (p: Pick<Puzzle, "board" | "queue" | "goals" | "glow">, queueLength = p.queue.length, width = 160) =>
  solve(p.board, p.queue.slice(0, queueLength), p.goals, 0, width, undefined, undefined, p.glow ?? []);

// ---------- Generator ----------

// The Daily puzzle's random generator: rocks and make goals (the chain goal was hard to read; Dec 15).
const GOAL_KINDS = ["rocks", "make"] as const;

function pick<T>(rng: RngState, items: readonly T[]): [T, RngState] {
  const [r, next] = nextRandom(rng);
  return [items[Math.floor(r * items.length)], next];
}

/** Build one candidate puzzle from the rng. */
function candidate(rng: RngState, spec: PuzzleSpec): [Omit<Puzzle, "par" | "solution" | "seed">, RngState] {
  let r: number;
  const kinds: GoalKind[] = [];
  for (const want of spec.kinds) {
    let kind: GoalKind;
    [kind, rng] = pick(rng, GOAL_KINDS);
    if (want) kind = want;
    else while (kinds.includes(kind)) kind = GOAL_KINDS[(GOAL_KINDS.indexOf(kind) + 1) % GOAL_KINDS.length];
    kinds.push(kind);
  }
  const n = spec.size;
  const board = emptyBoard(n);

  // Rocks first (more for the rocks goal), never in a corner so each can be reached.
  const rockCount = kinds.includes("rocks") ? 2 + spec.rocks : spec.rocks;
  for (let k = 0; k < rockCount; k++) {
    for (let tries = 0; tries < 20; tries++) {
      [r, rng] = nextRandom(rng);
      const c = Math.floor(r * board.length);
      const x = c % n;
      const y = Math.floor(c / n);
      const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
      if (board[c] === 0 && !corner && !neighbors(c, n).some((m) => board[m] === ROCK)) {
        board[c] = ROCK;
        break;
      }
    }
  }

  // Tiles, never already forming a group of 3.
  for (let c = 0; c < board.length; c++) {
    if (board[c] !== 0) continue;
    [r, rng] = nextRandom(rng);
    if (r > spec.density) continue;
    for (let tries = 0; tries < 4; tries++) {
      [r, rng] = nextRandom(rng);
      board[c] = 1 + Math.floor(r * spec.maxStart);
      if (connectedGroup(board, c).length < MIN_GROUP) break;
      board[c] = 0;
    }
  }

  // The queue: tiles that match what's on the board, plus a few spoilers.
  const queue: number[] = [];
  for (let k = 0; k < spec.queue; k++) {
    [r, rng] = nextRandom(rng);
    queue.push(1 + Math.floor(r * Math.min(spec.maxStart, spec.maxStart - 1 + (r > 0.7 ? 1 : 0))));
  }

  const top = Math.max(0, ...board, ...queue);
  const goals: PuzzleGoal[] = kinds.map((kind) =>
    kind === "rocks" ? { kind: "rocks" } : kind === "make" ? { kind: "make", tile: Math.max(top, 3) + 1 } : { kind: "chain", length: spec.chain },
  );
  return [{ tier: spec.tier, board, queue, goals }, rng];
}

/**
 * Generate a puzzle for a seed and spec. Deterministic. Every puzzle returned
 * has a known solution, so it is always solvable.
 */
export function generateFromSpec(seed: number, spec: PuzzleSpec, fallbackKinds = true, attempts = 50): Puzzle {
  let rng = nextRandom(seed ^ 0x1b873593)[1];
  const [lo, hi] = spec.par;
  const distance = (par: number) => (par < lo ? lo - par : par > hi ? par - hi : 0);
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    let c: ReturnType<typeof candidate>[0];
    // If the wanted goals won't fit the band, later attempts let the goals vary.
    [c, rng] = candidate(rng, attempt < attempts / 2 || !fallbackKinds ? spec : { ...spec, kinds: spec.kinds.map(() => null) });
    // Too easy? Reject anything that can be finished in fewer moves than the band allows.
    const quick = lo > 1 ? solve(c.board, c.queue.slice(0, lo - 1), c.goals, 0, 300) : null;
    const solution = quick ?? solve(c.board, c.queue, c.goals);
    if (!solution) continue;
    const puzzle: Puzzle = { ...c, seed, par: solution.length, solution };
    if (distance(puzzle.par) === 0) return puzzle;
    // Keep the closest miss in case nothing fits the band (very rare).
    if (!best || distance(puzzle.par) < distance(best.par)) best = puzzle;
  }
  return best ?? generateFromSpec(seed + 7919, spec, fallbackKinds, attempts);
}

/** The Daily puzzle's recipe for a difficulty tier. The goal rotates day by day. */
export function dailySpec(seed: number, tier: 0 | 1 | 2): PuzzleSpec {
  return {
    size: PUZZLE_SIZE,
    kinds: [GOAL_KINDS[Math.abs(seed) % GOAL_KINDS.length]],
    par: PAR_BAND[tier],
    queue: 7 + tier,
    maxStart: 3 + tier,
    density: 0.38 + tier * 0.05,
    rocks: tier,
    chain: tier === 0 ? 2 : 3,
    tier,
  };
}

/** Today's (or any day's) Daily puzzle. */
export function generatePuzzle(seed: number, tier: 0 | 1 | 2): Puzzle {
  return generateFromSpec(seed, dailySpec(seed, tier));
}

/** Monday and Tuesday are gentle, Wednesday to Friday medium, the weekend tough. */
export function tierFor(date: Date): 0 | 1 | 2 {
  const day = date.getDay(); // 0 = Sunday
  return day === 1 || day === 2 ? 0 : day === 0 || day === 6 ? 2 : 1;
}

// ---------- Playing a puzzle ----------

export interface PuzzleState {
  puzzle: Puzzle;
  board: Board;
  /** Index of the next tile in the queue. */
  step: number;
  /** Which goals have been reached. */
  done: boolean[];
  /** Per-goal tally (lit glowing squares, tiles made for an order); see advanceTally. */
  tally: number[];
  history: { board: Board; done: boolean[]; tally: number[] }[];
  solved: boolean;
  failed: boolean;
  bestChain: number;
  /** Biggest tile any merge made this attempt (0 = no merge yet). */
  bestMade: number;
}

export function startPuzzle(puzzle: Puzzle): PuzzleState {
  return { puzzle, board: puzzle.board.slice(), step: 0, done: puzzle.goals.map(() => false), tally: puzzle.goals.map(() => 0), history: [], solved: false, failed: false, bestChain: 0, bestMade: 0 };
}

export function puzzleMove(state: PuzzleState, at: number): { state: PuzzleState; steps: MergeStep[]; points: number; reached: number[] } | null {
  if (state.solved || state.failed || state.board[at] !== 0 || state.step >= state.puzzle.queue.length) return null;
  const r = placeAndResolve(state.board, at, state.puzzle.queue[state.step]);
  const step = state.step + 1;
  const glow = state.puzzle.glow ?? [];
  const tally = advanceTally(state.puzzle.goals, state.tally, r.steps, glow);
  const done = markGoals(state.puzzle.goals, state.done, r.board, r.steps, tally, glow.length);
  const solved = done.every(Boolean);
  const failed = !solved && (step >= state.puzzle.queue.length || !r.board.includes(0));
  return {
    state: {
      ...state,
      board: r.board,
      step,
      done,
      tally,
      history: [...state.history, { board: state.board, done: state.done, tally: state.tally }],
      solved,
      failed,
      bestChain: Math.max(state.bestChain, r.steps.length),
      bestMade: Math.max(state.bestMade, ...r.steps.map((s) => s.to)),
    },
    steps: r.steps,
    points: r.points,
    reached: done.flatMap((d, i) => (d && !state.done[i] ? [i] : [])),
  };
}

/** Free undo: it's a puzzle, experimenting is the point. */
export function puzzleUndo(state: PuzzleState): PuzzleState | null {
  if (!state.history.length || state.solved) return null;
  const last = state.history[state.history.length - 1];
  return {
    ...state,
    board: last.board,
    done: last.done,
    tally: last.tally,
    history: state.history.slice(0, -1),
    step: state.step - 1,
    failed: false,
  };
}

/** The next move of a solution from where the player is now, or null if this position can't be solved. */
export function puzzleHint(state: PuzzleState): number | null {
  if (state.solved || state.failed) return null;
  const path = solve(state.board, state.puzzle.queue, state.puzzle.goals, state.step, 300, state.done, state.tally, state.puzzle.glow ?? []);
  return path ? path[0] : null;
}

/**
 * Design check: how many tiles in a solution never take part in a merge
 * ("parked" tiles). Designed levels have none: every tile you place matters.
 * Also reports how many merges the winning move makes (the finale).
 */
export function auditSolution(p: Pick<Puzzle, "board" | "queue">, solution: readonly number[]): { parked: number; finale: number } {
  let board = p.board.slice();
  const origin = new Map<number, number>(); // cell -> move whose tile sits there
  const used = new Set<number>();
  let finale = 0;
  solution.forEach((cell, m) => {
    const r = placeAndResolve(board, cell, p.queue[m]);
    origin.set(cell, m);
    for (const st of r.steps)
      for (const g of st.group) {
        const o = origin.get(g);
        if (o !== undefined) used.add(o);
        origin.delete(g);
      }
    if (m === solution.length - 1) finale = r.steps.length;
    board = r.board;
  });
  return { parked: solution.length - used.size, finale };
}

/** Is a cell one of the puzzle's glowing squares, and has it been lit? */
export function glowAt(state: PuzzleState, cell: number): "lit" | "glow" | null {
  const glow = state.puzzle.glow ?? [];
  const k = glow.indexOf(cell);
  if (k < 0) return null;
  const gi = state.puzzle.goals.findIndex((g) => g.kind === "glow");
  return gi >= 0 && state.tally[gi] >> k & 1 ? "lit" : "glow";
}

/**
 * How far an attempt got on one goal, from what actually happened (nothing invented):
 * make → biggest tile a merge made; rocks → rocks gone of the rocks the level started with;
 * chain → longest chain; clear → tiles cleared (left = tiles still to clear); glow → squares lit; order → tiles made.
 * `left` is how many steps short it is (0 = reached).
 */
export function goalProgress(state: PuzzleState, index: number): { have: number; need: number; left: number } {
  const goal = state.puzzle.goals[index];
  const startRocks = state.puzzle.board.filter(isRock).length;
  if (goal.kind === "clear") {
    // have = tiles cleared so far (of the tiles the level started with, less the one that stays); left = tiles to go
    const start = tilesOn(state.puzzle.board);
    const now = tilesOn(state.board);
    const need = Math.max(1, start - 1);
    if (state.done[index]) return { have: need, need, left: 0 };
    return { have: Math.max(0, Math.min(need, start - now)), need, left: Math.max(1, now - 1) };
  }
  if (state.done[index]) {
    const need =
      goal.kind === "make" ? goal.tile : goal.kind === "chain" ? goal.length : goal.kind === "glow" ? (state.puzzle.glow ?? []).length : goal.kind === "order" ? goal.count : startRocks;
    return { have: need, need, left: 0 };
  }
  // Progress toward "Make a N" is the biggest tile a merge built, not a tile that was dealt: a dealt 3 doesn't
  // mean you were one step from a 4 (that still takes three 3s).
  if (goal.kind === "make") return { have: state.bestMade, need: goal.tile, left: goal.tile - state.bestMade };
  if (goal.kind === "chain") return { have: state.bestChain, need: goal.length, left: goal.length - state.bestChain };
  if (goal.kind === "glow") {
    const need = (state.puzzle.glow ?? []).length;
    const have = bits(state.tally[index]);
    return { have, need, left: need - have };
  }
  if (goal.kind === "order") return { have: state.tally[index], need: goal.count, left: goal.count - state.tally[index] };
  const now = state.board.filter(isRock).length;
  return { have: startRocks - now, need: startRocks, left: now };
}

/** "So close": every goal still open is exactly one step short (one tile value, one rock, one square, one tile). */
export const soClose = (state: PuzzleState) =>
  !state.solved && state.puzzle.goals.every((_, i) => goalProgress(state, i).left <= 1);
