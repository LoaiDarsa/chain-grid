import {
  blastArea,
  emptyBoard,
  emptyCells,
  growBoard,
  isFull,
  placeAndResolve,
  ROCK,
  sizeOf,
  START_SIZE,
  type Board,
  type MergeStep,
} from "./board";
import { dealTile, pickCell, stageFor } from "./dealer";
import { FIRST_GOAL_AFTER, GOAL_GAP, makeGoal, progressGoal, type Goal } from "./goals";
import { offerPerks, type PerkId } from "./perks";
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

/** The rock landing square is normally revealed when the countdown reaches this number. */
export const REVEAL_ROCK_AT = 2;
/** With the Lookout perk. */
export const LOOKOUT_REVEAL_AT = 4;
export const MAX_BOOSTERS = 3;
export const UNDOS_PER_GAME = 1;

/** Everything about a run that a move can change (and undo restores). */
interface Core {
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
  /** Streak Shield perk: whether the current streak already used its free miss. */
  shieldUsed: boolean;
  /** Separate random stream for rocks, so rocks never affect the tiles dealt. */
  rockRng: RngState;
  /** Moves until the next rock drops, or null when rocks are not active yet. */
  rockIn: number | null;
  /** Where the next rock(s) will land (revealed ahead of time); empty until revealed. */
  rockTargets: number[];
  rocksSmashed: number;
  /** Separate random stream for goals and perk offers. */
  goalRng: RngState;
  goal: Goal | null;
  /** Moves until the next goal appears (when there is no goal). */
  goalGap: number;
  goalsDone: number;
  perks: PerkId[];
  /** Perks offered after the board grew; the player must pick one before the next move. */
  perkOffer: PerkId[] | null;
  hammers: number;
  bombs: number;
  swaps: number;
}

export interface GameState extends Core {
  mode: Mode;
  seed: RngState;
  undosLeft: number;
  /** State before the last action, or null if there is nothing to undo. */
  previous: Core | null;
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
  /** Points actually added to the score by merges (goal bonuses are separate). */
  points: number;
  level: number;
  levelUp: boolean;
  /** Board growth this move: old and new size, and how old cells map to new ones. */
  grew: { from: number; to: number; map: (i: number) => number } | null;
  /** Cells where rocks dropped at the end of this move. */
  rocksDropped: number[];
  rocksSmashed: number;
  /** A goal that finished on this move. */
  goalResult: { goal: Goal; status: "done" | "failed" } | null;
  /** A goal that appeared on this move. */
  newGoal: Goal | null;
}

/** Current level: the stage of the most recently dealt tile. */
export function levelOf(state: Pick<GameState, "dealt">): number {
  return stageFor(state.dealt - 1).level;
}

export const has = (s: Pick<Core, "perks">, perk: PerkId) => s.perks.includes(perk);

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
    board: emptyBoard(START_SIZE),
    current,
    next,
    score: 0,
    moves: 0,
    topTile: 0,
    longestChain: 0,
    streak: 0,
    shieldUsed: false,
    rockRng: nextRandom(seed ^ 0x2545f491)[1],
    rockIn: null,
    rockTargets: [],
    rocksSmashed: 0,
    goalRng: nextRandom(seed ^ 0x5bd1e995)[1],
    goal: null,
    goalGap: FIRST_GOAL_AFTER,
    goalsDone: 0,
    perks: [],
    perkOffer: null,
    hammers: 0,
    bombs: 0,
    swaps: 0,
    undosLeft: UNDOS_PER_GAME,
    previous: null,
    over: false,
  };
}

function core(s: GameState): Core {
  const { mode: _m, seed: _s, undosLeft: _u, previous: _p, over: _o, ...rest } = s;
  return structuredClone(rest);
}

/**
 * Rock countdown after a move. Rocks start at the first level with a
 * `rockEvery`, count down once per move, drop on the revealed target squares,
 * then restart. Targets are uniformly random EMPTY squares, revealed ahead of
 * time; if the player fills one, a new one is revealed.
 */
function advanceRocks(
  board: Board,
  rock: Pick<Core, "rockRng" | "rockIn" | "rockTargets">,
  rockEvery: number | null,
  perDrop: number,
  revealAt: number,
): { board: Board; rockRng: RngState; rockIn: number | null; rockTargets: number[]; dropped: number[] } {
  let { rockRng, rockIn } = rock;
  const dropped: number[] = [];
  if (rockEvery === null) return { board, rockRng, rockIn: null, rockTargets: [], dropped };

  const reveal = (targets: number[]) => {
    while (targets.length < perDrop) {
      let cell: number | null;
      [cell, rockRng] = pickCell(rockRng, emptyCells(board).filter((c) => !targets.includes(c)));
      if (cell === null) break;
      targets.push(cell);
    }
    return targets;
  };

  rockIn = rockIn === null ? rockEvery : Math.min(rockIn - 1, rockEvery);
  let targets = rock.rockTargets.filter((t) => board[t] === 0);
  if (rockIn <= 0) {
    targets = reveal(targets);
    if (targets.length) {
      board = board.slice();
      for (const t of targets) board[t] = ROCK;
      dropped.push(...targets);
    }
    rockIn = rockEvery;
    targets = [];
  }
  if (rockIn <= revealAt) targets = reveal(targets);
  return { board, rockRng, rockIn, rockTargets: targets, dropped };
}

/** Returns null if the move is not allowed (game over, cell taken, or a perk choice is pending). */
export function playMove(state: GameState, at: number): MoveResult | null {
  if (state.over || state.perkOffer || state.board[at] !== 0) return null;
  const placedTile = state.current;
  const merged = placeAndResolve(state.board, at, placedTile, { smashDiagonal: has(state, "breaker") });
  const { steps } = merged;
  const basePoints = merged.points;

  // Streak (with the optional Streak Shield).
  let streak: number;
  let shieldUsed: boolean;
  if (steps.length) {
    streak = state.streak + 1;
    shieldUsed = streak === 1 ? false : state.shieldUsed;
  } else if (state.streak > 0 && has(state, "shield") && !state.shieldUsed) {
    streak = state.streak;
    shieldUsed = true;
  } else {
    streak = 0;
    shieldUsed = false;
  }
  const multiplier = steps.length > 0 ? streakMultiplier(streak) : 1;
  const points = Math.round(basePoints * multiplier);

  // Deal the next tile (fair dealer: depends only on seed + deal index).
  const [newNext, rng] = dealTile(state.rng, state.dealt);
  const dealt = state.dealt + 1;
  const stage = stageFor(dealt - 1);
  const levelUp = stage.level > levelOf(state);

  // Board growth: a relief moment, then a perk choice.
  let board = merged.board;
  let rockTargets = state.rockTargets;
  let grew: MoveResult["grew"] = null;
  let goalRng = state.goalRng;
  let perkOffer: PerkId[] | null = null;
  const oldSize = sizeOf(board);
  if (stage.boardSize > oldSize) {
    const offset = oldSize % 2 === 1 ? 0 : 1; // 5→6 grows right/bottom, 6→7 grows left/top
    const g = growBoard(board, stage.boardSize, Math.min(offset, stage.boardSize - oldSize));
    board = g.board;
    rockTargets = rockTargets.map(g.map);
    grew = { from: oldSize, to: stage.boardSize, map: g.map };
    [perkOffer, goalRng] = offerPerks(goalRng, state.perks);
  }

  // Rocks.
  const rocks = advanceRocks(
    board,
    { rockRng: state.rockRng, rockIn: state.rockIn, rockTargets },
    stage.rockEvery === null ? null : stage.rockEvery + (has(state, "slowRocks") ? 1 : 0),
    stage.rocksPerDrop ?? 1,
    has(state, "lookout") ? LOOKOUT_REVEAL_AT : REVEAL_ROCK_AT,
  );
  board = rocks.board;

  // Goals.
  let goal = state.goal;
  let goalGap = state.goalGap;
  let goalsDone = state.goalsDone;
  let hammers = state.hammers;
  let bombs = state.bombs;
  let swaps = state.swaps;
  let goalResult: MoveResult["goalResult"] = null;
  let newGoal: Goal | null = null;
  if (goal) {
    const r = progressGoal(goal, { steps, points, streak, empties: emptyCells(board).length });
    if (r.status === "active") goal = r.goal;
    else {
      goalResult = { goal: r.goal, status: r.status };
      if (r.status === "done") {
        goalsDone++;
        if (r.goal.reward === "hammer") hammers = Math.min(hammers + 1, MAX_BOOSTERS);
        else if (r.goal.reward === "bomb") bombs = Math.min(bombs + 1, MAX_BOOSTERS);
        else swaps = Math.min(swaps + 1, MAX_BOOSTERS);
      }
      goal = null;
      goalGap = GOAL_GAP;
    }
  } else if (--goalGap <= 0) {
    [newGoal, goalRng] = makeGoal(goalRng, stage.level);
    goal = newGoal;
  }

  const topTile = Math.max(state.topTile, placedTile, ...steps.map((s) => s.to));
  const rocksSmashed = steps.reduce((n, s) => n + s.smashed.length, 0);
  const next: GameState = {
    ...state,
    board,
    rng,
    dealt,
    current: state.next,
    next: newNext,
    score: state.score + points,
    moves: state.moves + 1,
    topTile,
    longestChain: Math.max(state.longestChain, steps.length),
    streak,
    shieldUsed,
    rockRng: rocks.rockRng,
    rockIn: rocks.rockIn,
    rockTargets: rocks.rockTargets,
    rocksSmashed: state.rocksSmashed + rocksSmashed,
    goalRng,
    goal,
    goalGap,
    goalsDone,
    perkOffer,
    hammers,
    bombs,
    swaps,
    previous: core(state),
    over: isFull(board),
  };
  return {
    state: next,
    placedAt: at,
    placedTile,
    steps,
    basePoints,
    multiplier,
    points,
    level: stage.level,
    levelUp,
    grew,
    rocksDropped: rocks.dropped,
    rocksSmashed,
    goalResult,
    newGoal,
  };
}

/** Pick one of the offered perks. Toolkit pays out one of each tool immediately. */
export function choosePerk(state: GameState, perk: PerkId): GameState | null {
  if (!state.perkOffer?.includes(perk)) return null;
  const toolkit = perk === "toolkit";
  const add = (n: number) => (toolkit ? Math.min(n + 1, MAX_BOOSTERS) : n);
  return {
    ...state,
    perks: toolkit ? state.perks : [...state.perks, perk],
    perkOffer: null,
    hammers: add(state.hammers),
    bombs: add(state.bombs),
    swaps: add(state.swaps),
  };
}

/** Bomb: clear the target square and everything around it (3×3). Not a move. Works even on a full board. */
export function useBomb(state: GameState, cell: number): GameState | null {
  if (state.bombs <= 0 || state.perkOffer || cell < 0 || cell >= state.board.length) return null;
  const area = blastArea(cell, sizeOf(state.board));
  if (area.every((c) => state.board[c] === 0)) return null;
  const board = state.board.slice();
  let rocks = 0;
  for (const c of area) {
    if (board[c] === ROCK) rocks++;
    board[c] = 0;
  }
  return {
    ...state,
    board,
    bombs: state.bombs - 1,
    rocksSmashed: state.rocksSmashed + rocks,
    rockTargets: state.rockTargets,
    previous: core(state),
    over: false,
  };
}

/** Hammer: smash one rock or tile. Not a move (no tile dealt, rocks don't tick). Works even on a full board. */
export function useHammer(state: GameState, cell: number): GameState | null {
  if (state.hammers <= 0 || state.perkOffer || state.board[cell] === 0 || state.board[cell] === undefined) return null;
  const board = state.board.slice();
  const wasRock = board[cell] === ROCK;
  board[cell] = 0;
  return {
    ...state,
    board,
    hammers: state.hammers - 1,
    rocksSmashed: state.rocksSmashed + (wasRock ? 1 : 0),
    previous: core(state),
    over: false,
  };
}

/** Swap: exchange the Now and Next tiles. Not a move, and it never changes what the dealer deals. */
export function useSwap(state: GameState): GameState | null {
  if (state.swaps <= 0 || state.over || state.perkOffer || state.current === state.next) return null;
  return { ...state, current: state.next, next: state.current, swaps: state.swaps - 1, previous: core(state) };
}

export function canUndo(state: GameState): boolean {
  return state.undosLeft > 0 && state.previous !== null;
}

export function undo(state: GameState): GameState | null {
  if (!canUndo(state)) return null;
  return {
    ...state,
    ...structuredClone(state.previous!),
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
