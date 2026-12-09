import { emptyBoard, emptyCells, isFull, placeAndResolve, ROCK, type Board, type MergeStep } from "./board";
import { dealTile, pickCell, stageFor } from "./dealer";
import { nextRandom, type RngState } from "./rng";

export type Mode = "daily" | "endless";

/**
 * Hot streak: merging on consecutive moves multiplies that move's points.
 * Index = streak length after the move (1 = this is the first merging move).
 */
export const STREAK_MULTIPLIERS = [1, 1, 1.5, 2, 2.5, 3] as const;
export function streakMultiplier(streak: number): number {
  return STREAK_MULTIPLIERS[Math.min(Math.max(streak, 0), STREAK_MULTIPLIERS.length - 1)];
}

/** Everything needed to restore a game exactly (used by undo). */
interface Snapshot {
  board: Board;
  rng: RngState;
  /** How many tiles have been dealt so far (drives the level schedule). */
  dealt: number;
  current: number;
  next: number;
  score: number;
  moves: number;
  topTile: number;
  longestChain: number;
  streak: number;
  /** Separate random stream for rocks, so rocks never affect the tiles dealt. */
  rockRng: RngState;
  /** Moves until the next rock drops, or null when rocks are not active yet. */
  rockIn: number | null;
  /** Where the next rock will land (revealed REVEAL_ROCK_AT moves ahead), or null. */
  rockTarget: number | null;
  rocksSmashed: number;
}

/** The landing square is revealed when the countdown reaches this number. */
export const REVEAL_ROCK_AT = 2;

export interface GameState extends Snapshot {
  mode: Mode;
  seed: RngState;
  undosLeft: number;
  /** State before the last move, or null if there is nothing to undo. */
  previous: Snapshot | null;
  over: boolean;
}

export interface MoveResult {
  state: GameState;
  placedAt: number;
  placedTile: number;
  steps: MergeStep[];
  /** Points from merges before the streak multiplier. */
  basePoints: number;
  multiplier: number;
  /** Points actually added to the score. */
  points: number;
  /** Level after the move, and whether it went up on this move. */
  level: number;
  levelUp: boolean;
  /** Cell where a rock dropped at the end of this move, or null. */
  rockDropped: number | null;
  rocksSmashed: number;
}

export const UNDOS_PER_GAME = 1;

/** Current level: the stage of the most recently dealt tile. */
export function levelOf(state: Pick<GameState, "dealt">): number {
  return stageFor(state.dealt - 1).level;
}

export function newGame(mode: Mode, seed: RngState): GameState {
  let rng = seed;
  let current: number;
  let next: number;
  [current, rng] = dealTile(rng, 0);
  [next, rng] = dealTile(rng, 1);
  return {
    mode,
    seed,
    rng,
    dealt: 2,
    board: emptyBoard(),
    current,
    next,
    score: 0,
    moves: 0,
    topTile: 0,
    longestChain: 0,
    streak: 0,
    rockRng: nextRandom(seed ^ 0x2545f491)[1],
    rockIn: null,
    rockTarget: null,
    rocksSmashed: 0,
    undosLeft: UNDOS_PER_GAME,
    previous: null,
    over: false,
  };
}

function snapshot(s: GameState): Snapshot {
  return {
    board: s.board.slice(),
    rng: s.rng,
    dealt: s.dealt,
    current: s.current,
    next: s.next,
    score: s.score,
    moves: s.moves,
    topTile: s.topTile,
    longestChain: s.longestChain,
    streak: s.streak,
    rockRng: s.rockRng,
    rockIn: s.rockIn,
    rockTarget: s.rockTarget,
    rocksSmashed: s.rocksSmashed,
  };
}

/**
 * Rock countdown after a move. Rocks start at the first level with a
 * `rockEvery`, count down once per move, drop on the revealed target square,
 * then restart. The target is a uniformly random EMPTY square, revealed
 * REVEAL_ROCK_AT moves ahead; if the player fills it, a new one is revealed.
 */
function advanceRocks(
  board: Board,
  rock: { rockRng: RngState; rockIn: number | null; rockTarget: number | null },
  rockEvery: number | null,
): { board: Board; rockRng: RngState; rockIn: number | null; rockTarget: number | null; dropped: number | null } {
  let { rockRng, rockIn, rockTarget } = rock;
  let dropped: number | null = null;
  if (rockEvery === null) return { board, rockRng, rockIn: null, rockTarget: null, dropped };

  rockIn = rockIn === null ? rockEvery : Math.min(rockIn - 1, rockEvery);
  if (rockTarget !== null && board[rockTarget] !== 0) rockTarget = null;
  if (rockIn <= 0) {
    let cell = rockTarget;
    if (cell === null) [cell, rockRng] = pickCell(rockRng, emptyCells(board));
    if (cell !== null) {
      board = board.slice();
      board[cell] = ROCK;
      dropped = cell;
    }
    rockIn = rockEvery;
    rockTarget = null;
  }
  if (rockIn <= REVEAL_ROCK_AT && rockTarget === null) {
    [rockTarget, rockRng] = pickCell(rockRng, emptyCells(board));
  }
  return { board, rockRng, rockIn, rockTarget, dropped };
}

/** Returns null if the move is not allowed (game over or cell taken). */
export function playMove(state: GameState, at: number): MoveResult | null {
  if (state.over || state.board[at] !== 0) return null;
  const placedTile = state.current;
  const merged = placeAndResolve(state.board, at, placedTile);
  const { steps, points: basePoints } = merged;
  const [newNext, rng] = dealTile(state.rng, state.dealt);
  const dealt = state.dealt + 1;
  const rocks = advanceRocks(merged.board, state, stageFor(dealt - 1).rockEvery);
  const streak = steps.length > 0 ? state.streak + 1 : 0;
  const multiplier = steps.length > 0 ? streakMultiplier(streak) : 1;
  const points = Math.round(basePoints * multiplier);
  const topTile = Math.max(state.topTile, placedTile, ...steps.map((s) => s.to));
  const rocksSmashed = steps.reduce((n, s) => n + s.smashed.length, 0);
  const next: GameState = {
    ...state,
    board: rocks.board,
    rng,
    dealt,
    current: state.next,
    next: newNext,
    score: state.score + points,
    moves: state.moves + 1,
    topTile,
    longestChain: Math.max(state.longestChain, steps.length),
    streak,
    rockRng: rocks.rockRng,
    rockIn: rocks.rockIn,
    rockTarget: rocks.rockTarget,
    rocksSmashed: state.rocksSmashed + rocksSmashed,
    previous: snapshot(state),
    over: isFull(rocks.board),
  };
  const level = levelOf(next);
  return {
    state: next,
    placedAt: at,
    placedTile,
    steps,
    basePoints,
    multiplier,
    points,
    level,
    levelUp: level > levelOf(state),
    rockDropped: rocks.dropped,
    rocksSmashed,
  };
}

export function canUndo(state: GameState): boolean {
  return state.undosLeft > 0 && state.previous !== null;
}

export function undo(state: GameState): GameState | null {
  if (!canUndo(state)) return null;
  return {
    ...state,
    ...state.previous!,
    board: state.previous!.board.slice(),
    undosLeft: state.undosLeft - 1,
    previous: null,
    over: false,
  };
}

/** Daily seed: the local calendar date as YYYYMMDD, same for everyone that day. */
export function dailySeed(date: Date): RngState {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Daily puzzle number, counting from launch day (Daily #1 = 1 Dec 2026). */
export const LAUNCH_DAY = new Date(2026, 11, 1);
export function dailyNumber(date: Date): number {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - LAUNCH_DAY.getTime()) / 86_400_000) + 1;
}

/**
 * Consecutive-day streak ending on `today`, given the daily numbers the
 * player has finished. A streak survives until the end of the next day.
 */
export function dayStreak(playedDays: number[], today: number): number {
  const set = new Set(playedDays);
  let day = set.has(today) ? today : today - 1;
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day--;
  }
  return streak;
}
