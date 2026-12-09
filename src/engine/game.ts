import { emptyBoard, isFull, placeAndResolve, type Board, type MergeStep } from "./board";
import { dealTile } from "./dealer";
import type { RngState } from "./rng";

export type Mode = "daily" | "endless";

/** Everything needed to restore a game exactly (used by undo). */
interface Snapshot {
  board: Board;
  rng: RngState;
  current: number;
  next: number;
  score: number;
  moves: number;
  topTile: number;
  longestChain: number;
}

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
}

export const UNDOS_PER_GAME = 1;

export function newGame(mode: Mode, seed: RngState): GameState {
  let rng = seed;
  let current: number;
  let next: number;
  [current, rng] = dealTile(rng);
  [next, rng] = dealTile(rng);
  return {
    mode,
    seed,
    rng,
    board: emptyBoard(),
    current,
    next,
    score: 0,
    moves: 0,
    topTile: 0,
    longestChain: 0,
    undosLeft: UNDOS_PER_GAME,
    previous: null,
    over: false,
  };
}

function snapshot(s: GameState): Snapshot {
  return {
    board: s.board.slice(),
    rng: s.rng,
    current: s.current,
    next: s.next,
    score: s.score,
    moves: s.moves,
    topTile: s.topTile,
    longestChain: s.longestChain,
  };
}

/** Returns null if the move is not allowed (game over or cell taken). */
export function playMove(state: GameState, at: number): MoveResult | null {
  if (state.over || state.board[at] !== 0) return null;
  const placedTile = state.current;
  const { board, steps, points } = placeAndResolve(state.board, at, placedTile);
  const [newNext, rng] = dealTile(state.rng);
  const topTile = Math.max(state.topTile, placedTile, ...steps.map((s) => s.to));
  const next: GameState = {
    ...state,
    board,
    rng,
    current: state.next,
    next: newNext,
    score: state.score + points,
    moves: state.moves + 1,
    topTile,
    longestChain: Math.max(state.longestChain, steps.length),
    previous: snapshot(state),
    over: isFull(board),
  };
  return { state: next, placedAt: at, placedTile, steps };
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
