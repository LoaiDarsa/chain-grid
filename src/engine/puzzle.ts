import { connectedGroup, emptyBoard, MIN_GROUP, neighbors, placeAndResolve, ROCK, type Board, type MergeStep } from "./board";
import { nextRandom, type RngState } from "./rng";

/**
 * Daily puzzle: a crafted 5×5 board, a known queue of tiles and ONE goal.
 * Same for everyone on a given date. No rocks fall and no luck is involved:
 * you can see every tile you will get, so it's a pure brain teaser.
 *
 * Each day's puzzle is built from the date seed, then checked by a solver.
 * Only puzzles the solver can finish (in a number of moves that suits the
 * day's difficulty) are published, so every daily is solvable. The solver's
 * move count is "par": match it for 3 stars.
 */
export type PuzzleGoal = { kind: "rocks" } | { kind: "make"; tile: number } | { kind: "chain"; length: number };

export interface Puzzle {
  seed: number;
  /** 0 = gentle (Mon, Tue), 1 = medium (Wed–Fri), 2 = tough (Sat, Sun). */
  tier: 0 | 1 | 2;
  board: Board;
  queue: number[];
  goal: PuzzleGoal;
  par: number;
  /** One known solution (cells to place on, in order). */
  solution: number[];
}

export const PUZZLE_SIZE = 5;
const PAR_BAND: Record<0 | 1 | 2, [number, number]> = { 0: [3, 4], 1: [4, 6], 2: [5, 8] };

export function goalText(goal: PuzzleGoal): string {
  if (goal.kind === "rocks") return "Smash every rock";
  if (goal.kind === "make") return `Make a ${goal.tile}`;
  return `Chain ${goal.length} merges in one move`;
}

/** Did this move (with these merge steps) reach the goal? */
export function goalMet(goal: PuzzleGoal, board: Board, steps: MergeStep[]): boolean {
  if (goal.kind === "rocks") return !board.includes(ROCK);
  if (goal.kind === "make") return board.some((v) => v >= goal.tile) || steps.some((s) => s.to >= goal.tile);
  return steps.length >= goal.length;
}

/** Stars for a solve: 3 at or under par, 2 within par+2, otherwise 1. */
export function starsFor(par: number, moves: number): 1 | 2 | 3 {
  return moves <= par ? 3 : moves <= par + 2 ? 2 : 1;
}

// ---------- Solver (beam search, deterministic) ----------

function pairs(board: Board): number {
  let n = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] <= 0) continue;
    for (const j of neighbors(i, PUZZLE_SIZE)) if (j > i && board[j] === board[i]) n++;
  }
  return n;
}

function heuristic(goal: PuzzleGoal, board: Board): number {
  let h = pairs(board) * 4 + board.filter((v) => v === 0).length;
  if (goal.kind === "rocks") {
    h -= board.filter((v) => v === ROCK).length * 60;
    // Pairs next to a rock are worth extra: they're one tile away from smashing it.
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== ROCK) continue;
      for (const j of neighbors(i, PUZZLE_SIZE)) if (board[j] === 0) h += 1;
    }
  } else if (goal.kind === "make") {
    const top = Math.max(...board);
    h += top * 40 + board.filter((v) => v === top).length * 15;
  }
  return h;
}

/**
 * Find the fewest moves (as far as a beam of `width` can see) that reach the
 * goal from `board`, using the queue from index `from`. Returns the cells to
 * play, or null if none was found.
 */
export function solve(board: Board, queue: readonly number[], goal: PuzzleGoal, from = 0, width = 160): number[] | null {
  let beam: { board: Board; path: number[] }[] = [{ board, path: [] }];
  for (let q = from; q < queue.length; q++) {
    const seen = new Set<string>();
    const next: { board: Board; path: number[]; h: number }[] = [];
    for (const st of beam) {
      for (let at = 0; at < st.board.length; at++) {
        if (st.board[at] !== 0) continue;
        const r = placeAndResolve(st.board, at, queue[q]);
        const path = [...st.path, at];
        if (goalMet(goal, r.board, r.steps)) return path;
        if (!r.board.includes(0)) continue;
        const key = r.board.join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ board: r.board, path, h: heuristic(goal, r.board) });
      }
    }
    if (!next.length) return null;
    next.sort((a, b) => b.h - a.h);
    beam = next.slice(0, width);
  }
  return null;
}

// ---------- Generator ----------

const GOAL_KINDS = ["rocks", "make", "chain"] as const;

function pick<T>(rng: RngState, items: readonly T[]): [T, RngState] {
  const [r, next] = nextRandom(rng);
  return [items[Math.floor(r * items.length)], next];
}

/** Build one candidate puzzle from the rng. */
function candidate(rng: RngState, tier: 0 | 1 | 2, wanted?: PuzzleGoal["kind"]): [Omit<Puzzle, "par" | "solution" | "seed">, RngState] {
  let r: number;
  let kind: PuzzleGoal["kind"];
  [kind, rng] = pick(rng, GOAL_KINDS);
  if (wanted) kind = wanted;
  const maxStart = 3 + tier;
  const board = emptyBoard(PUZZLE_SIZE);

  // Rocks first (more for the rocks goal), never in a corner so each can be reached.
  const rockCount = kind === "rocks" ? 2 + tier : tier;
  for (let k = 0; k < rockCount; k++) {
    for (let tries = 0; tries < 20; tries++) {
      [r, rng] = nextRandom(rng);
      const c = Math.floor(r * board.length);
      const x = c % PUZZLE_SIZE;
      const y = Math.floor(c / PUZZLE_SIZE);
      const corner = (x === 0 || x === PUZZLE_SIZE - 1) && (y === 0 || y === PUZZLE_SIZE - 1);
      if (board[c] === 0 && !corner && !neighbors(c, PUZZLE_SIZE).some((n) => board[n] === ROCK)) {
        board[c] = ROCK;
        break;
      }
    }
  }

  // Tiles: about 40–50% of the squares, never already forming a group of 3.
  const density = 0.38 + tier * 0.05;
  for (let c = 0; c < board.length; c++) {
    if (board[c] !== 0) continue;
    [r, rng] = nextRandom(rng);
    if (r > density) continue;
    for (let tries = 0; tries < 4; tries++) {
      [r, rng] = nextRandom(rng);
      board[c] = 1 + Math.floor(r * maxStart);
      if (connectedGroup(board, c).length < MIN_GROUP) break;
      board[c] = 0;
    }
  }

  // The queue: tiles that match what's on the board, plus a few spoilers.
  const length = 7 + tier;
  const queue: number[] = [];
  for (let k = 0; k < length; k++) {
    [r, rng] = nextRandom(rng);
    queue.push(1 + Math.floor(r * Math.min(maxStart, 2 + tier + (r > 0.7 ? 1 : 0))));
  }

  const top = Math.max(0, ...board, ...queue);
  const goal: PuzzleGoal =
    kind === "rocks" ? { kind } : kind === "make" ? { kind, tile: Math.max(top, 3) + 1 } : { kind, length: tier === 0 ? 2 : 3 };
  return [{ tier, board, queue, goal }, rng];
}

/**
 * Generate the puzzle for a seed and difficulty tier. Deterministic.
 * Every puzzle returned has a known solution, so it is always solvable.
 */
export function generatePuzzle(seed: number, tier: 0 | 1 | 2): Puzzle {
  let rng = nextRandom(seed ^ 0x1b873593)[1];
  const [lo, hi] = PAR_BAND[tier];
  // The goal rotates day by day; if a day's goal won't fit the band, any goal will do.
  const wanted = GOAL_KINDS[Math.abs(seed) % GOAL_KINDS.length];
  const distance = (par: number) => (par < lo ? lo - par : par > hi ? par - hi : 0);
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < 50; attempt++) {
    let c: ReturnType<typeof candidate>[0];
    [c, rng] = candidate(rng, tier, attempt < 25 ? wanted : undefined);
    // Too easy? Reject anything that can be finished in fewer moves than the band allows.
    const quick = lo > 1 ? solve(c.board, c.queue.slice(0, lo - 1), c.goal, 0, 300) : null;
    const solution = quick ?? solve(c.board, c.queue, c.goal);
    if (!solution) continue;
    const puzzle: Puzzle = { ...c, seed, par: solution.length, solution };
    if (distance(puzzle.par) === 0) return puzzle;
    // Keep the closest miss in case nothing fits the band (very rare).
    if (!best || distance(puzzle.par) < distance(best.par)) best = puzzle;
  }
  return best ?? generatePuzzle(seed + 7919, tier);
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
  history: Board[];
  solved: boolean;
  failed: boolean;
  /** Merge steps of the last move (for chain goals and animations). */
  bestChain: number;
}

export function startPuzzle(puzzle: Puzzle): PuzzleState {
  return { puzzle, board: puzzle.board.slice(), step: 0, history: [], solved: false, failed: false, bestChain: 0 };
}

export function puzzleMove(state: PuzzleState, at: number): { state: PuzzleState; steps: MergeStep[]; points: number } | null {
  if (state.solved || state.failed || state.board[at] !== 0 || state.step >= state.puzzle.queue.length) return null;
  const r = placeAndResolve(state.board, at, state.puzzle.queue[state.step]);
  const step = state.step + 1;
  const solved = goalMet(state.puzzle.goal, r.board, r.steps);
  const failed = !solved && (step >= state.puzzle.queue.length || !r.board.includes(0));
  return {
    state: {
      ...state,
      board: r.board,
      step,
      history: [...state.history, state.board],
      solved,
      failed,
      bestChain: Math.max(state.bestChain, r.steps.length),
    },
    steps: r.steps,
    points: r.points,
  };
}

/** Free undo: it's a puzzle, experimenting is the point. */
export function puzzleUndo(state: PuzzleState): PuzzleState | null {
  if (!state.history.length || state.solved) return null;
  return {
    ...state,
    board: state.history[state.history.length - 1],
    history: state.history.slice(0, -1),
    step: state.step - 1,
    failed: false,
  };
}

/** The next move of a solution from where the player is now, or null if this position can't be solved. */
export function puzzleHint(state: PuzzleState): number | null {
  if (state.solved || state.failed) return null;
  const path = solve(state.board, state.puzzle.queue, state.puzzle.goal, state.step, 300);
  return path ? path[0] : null;
}
