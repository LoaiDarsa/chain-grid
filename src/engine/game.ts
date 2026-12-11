import {
  areAdjacent,
  blastArea,
  emptyBoard,
  growBoard,
  isFull,
  nextRockSquares,
  placeAndResolve,
  resolveAt,
  ROCK,
  ROCK_POINTS,
  sizeOf,
  START_SIZE,
  type Board,
  type MergeStep,
} from "./board";
import { dealTile, phaseAt, type Phase } from "./dealer";
import { offerPerks, type PerkId } from "./perks";
import { nextRandom, type RngState } from "./rng";

/**
 * Endless mode engine. Everything that decides features follows a published
 * rule: waves (dealer.ts), where rocks land (board.ts rockOrder), how tools
 * charge (TOOL_COST below), and the Supernova cost. Only the tiles dealt and
 * the perk offers are random, from seeded streams.
 */

/** Combo: merging on consecutive moves multiplies that move's points. Index = combo length. */
export const COMBO_MULTIPLIERS = [1, 1, 1.5, 2, 2.5, 3] as const;
export function comboMultiplier(streak: number): number {
  return COMBO_MULTIPLIERS[Math.min(Math.max(streak, 0), COMBO_MULTIPLIERS.length - 1)];
}

/**
 * Fever: merge on this many moves in a row and Fever starts. While it lasts,
 * every move's points and Supernova charge are doubled. A move without a
 * merge ends it. Pure skill and risk, no luck involved.
 */
export const FEVER_AT = 3;
export const FEVER_MULTIPLIER = 2;
export const inFever = (s: { streak: number }) => s.streak >= FEVER_AT;

/** Rock landing squares are revealed when the countdown reaches this number. */
export const REVEAL_ROCK_AT = 2;
export const MAX_TOOLS = 3;
export const UNDOS_PER_GAME = 1;
/** Long Breather: rocks stay quiet this many moves at the start of each Build-up. */
export const LONG_BREATHER_MOVES = 4;

export type Tool = "hammer" | "bomb" | "swap";
/**
 * Tools charge from matching actions:
 *  Hammer ← each rock smashed by a merge, Bomb ← each chain merge (2nd+ merge of a move),
 *  Swap ← each merge.
 */
export const TOOL_COST: Record<Tool, number> = { hammer: 3, bomb: 2, swap: 12 };

/** Supernova: charged by merges, chains and Combos; each use costs more. */
export const NOVA_FIRST_COST = 20;
export const NOVA_COST_STEP = 25;
export const NOVA_TILE_POINTS = 15;

/** Everything about a run that a move can change (and undo restores). */
interface Core {
  board: Board;
  rng: RngState;
  dealt: number;
  current: number;
  next: number;
  score: number;
  moves: number;
  topTile: number;
  longestChain: number;
  streak: number;
  rockIn: number | null;
  rockTargets: number[];
  rocksSmashed: number;
  perkRng: RngState;
  perks: PerkId[];
  perkOffer: PerkId[] | null;
  tools: Record<Tool, number>;
  charge: Record<Tool, number>;
  nova: number;
  novaCost: number;
  novasUsed: number;
  secondWindUsed: boolean;
  /** Moves played in Fever, and the most points scored in one Fever. */
  feverMoves: number;
  feverPoints: number;
  bestFever: number;
}

export interface GameState extends Core {
  mode: "endless";
  seed: RngState;
  /** Which corner the rock wall starts from (0–3), fixed per game. */
  rockCorner: number;
  undosLeft: number;
  previous: Core | null;
  over: boolean;
}

export interface MoveResult {
  state: GameState;
  placedAt: number;
  placedTile: number;
  steps: MergeStep[];
  basePoints: number;
  multiplier: number;
  points: number;
  phase: Phase;
  /** A new phase began on this move. */
  phaseChanged: boolean;
  grew: { from: number; to: number; map: (i: number) => number } | null;
  rocksDropped: number[];
  rocksSmashed: number;
  /** Tools that became ready on this move. */
  toolsGained: Tool[];
  /** The Supernova just became ready. */
  novaReady: boolean;
  /** Second Wind fired a free Supernova on this move. */
  secondWind: boolean;
  feverStarted: boolean;
  /** Fever ended on this move; how many points it was worth. */
  feverEnded: number | null;
}

export const has = (s: Pick<Core, "perks">, perk: PerkId) => s.perks.includes(perk);
export const phaseOf = (s: Pick<Core, "dealt">) => phaseAt(s.dealt - 1);

export function newGame(seed: RngState): GameState {
  let rng = seed;
  let current: number;
  let next: number;
  [current, rng] = dealTile(rng, 0);
  [next, rng] = dealTile(rng, 1);
  return {
    mode: "endless",
    seed,
    rockCorner: Math.floor(nextRandom(seed ^ 0x2545f491)[0] * 4),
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
    rockIn: null,
    rockTargets: [],
    rocksSmashed: 0,
    perkRng: nextRandom(seed ^ 0x5bd1e995)[1],
    perks: [],
    perkOffer: null,
    tools: { hammer: 0, bomb: 0, swap: 0 },
    charge: { hammer: 0, bomb: 0, swap: 0 },
    nova: 0,
    novaCost: NOVA_FIRST_COST,
    novasUsed: 0,
    secondWindUsed: false,
    feverMoves: 0,
    feverPoints: 0,
    bestFever: 0,
    undosLeft: UNDOS_PER_GAME,
    previous: null,
    over: false,
  };
}

function core(s: GameState): Core {
  const { mode: _m, seed: _s, rockCorner: _c, undosLeft: _u, previous: _p, over: _o, ...rest } = s;
  return structuredClone(rest);
}

/** Add charge to tools; returns the tools that became ready. */
function addCharge(s: Pick<Core, "tools" | "charge">, gains: Partial<Record<Tool, number>>): Tool[] {
  const gained: Tool[] = [];
  for (const tool of Object.keys(gains) as Tool[]) {
    if (!gains[tool]) continue;
    s.charge[tool] += gains[tool]!;
    while (s.charge[tool] >= TOOL_COST[tool] && s.tools[tool] < MAX_TOOLS) {
      s.charge[tool] -= TOOL_COST[tool];
      s.tools[tool]++;
      gained.push(tool);
    }
    if (s.tools[tool] >= MAX_TOOLS) s.charge[tool] = Math.min(s.charge[tool], TOOL_COST[tool]);
  }
  return gained;
}

function chargeFromSteps(s: Pick<Core, "perks">, steps: MergeStep[], includeSwap = true): Partial<Record<Tool, number>> {
  const rocks = steps.reduce((n, st) => n + st.smashed.length, 0);
  const chains = steps.filter((st) => st.chain >= 2).length;
  return {
    hammer: rocks * (has(s, "rockCrusher") ? 2 : 1),
    bomb: chains * (has(s, "chainReactor") ? 2 : 1),
    swap: includeSwap ? steps.length : 0,
  };
}

function resolveOpts(s: Pick<Core, "perks">) {
  return { bigJump: has(s, "mergeMaster"), rockPoints: ROCK_POINTS * (has(s, "rockCrusher") ? 2 : 1) };
}

/** Is the rock clock running at this deal index? (Long Breather keeps the start of each Build-up quiet.) */
function rockEveryAt(s: Pick<Core, "perks">, dealIndex: number): Phase["rockEvery"] {
  const p = phaseAt(dealIndex);
  if (p.rockEvery === null) return null;
  if (has(s, "longBreather") && p.name === "build" && dealIndex - p.fromDeal < LONG_BREATHER_MOVES) return null;
  return p.rockEvery;
}

/** Returns null if the move is not allowed (game over, cell taken, or a perk choice is pending). */
export function playMove(state: GameState, at: number): MoveResult | null {
  if (state.over || state.perkOffer || state.board[at] !== 0) return null;
  const s: Core = core(state);
  const placedTile = state.current;
  const merged = placeAndResolve(s.board, at, placedTile, resolveOpts(s));
  const { steps } = merged;

  // Combo, and Fever on top of it.
  const wasFever = inFever(s);
  s.streak = steps.length ? s.streak + 1 : 0;
  const fever = inFever(s);
  const multiplier = steps.length ? comboMultiplier(s.streak) * (fever ? FEVER_MULTIPLIER : 1) : 1;
  const points = Math.round(merged.points * multiplier);
  s.score += points;
  let feverEnded: number | null = null;
  if (fever) {
    s.feverMoves++;
    s.feverPoints = (wasFever ? s.feverPoints : 0) + points;
    s.bestFever = Math.max(s.bestFever, s.feverPoints);
  } else if (wasFever) {
    feverEnded = s.feverPoints;
    s.feverPoints = 0;
  }

  // Tools charge from what you did.
  const toolsGained = addCharge(s, chargeFromSteps(s, steps));

  // Supernova charge: +1 per merge, +2 more per chain merge, and +1 per Combo step beyond ×1.
  const before = s.nova;
  const chains = steps.filter((st) => st.chain >= 2).length;
  let novaGain = steps.length + chains * 2 + (steps.length && s.streak >= 2 ? s.streak - 1 : 0);
  if (fever) novaGain *= FEVER_MULTIPLIER;
  if (has(s, "novaCore")) novaGain = Math.round(novaGain * 1.5);
  s.nova = Math.min(s.nova + novaGain, s.novaCost);
  const novaReady = before < s.novaCost && s.nova >= s.novaCost;

  // Deal (fair dealer: seed + deal index only).
  const prevPhase = phaseAt(s.dealt - 1);
  const [newNext, rng] = dealTile(s.rng, s.dealt);
  s.rng = rng;
  s.dealt++;
  s.current = state.next;
  s.next = newNext;
  const phase = phaseAt(s.dealt - 1);

  // Growth at the start of a bigger wave: relief, then a perk choice.
  let board = merged.board;
  let grew: MoveResult["grew"] = null;
  const oldSize = sizeOf(board);
  if (phase.boardSize > oldSize) {
    const offset = oldSize % 2 === 1 ? 0 : 1; // 5→6 grows right/bottom, 6→7 grows left/top
    const g = growBoard(board, phase.boardSize, Math.min(offset, phase.boardSize - oldSize));
    board = g.board;
    grew = { from: oldSize, to: phase.boardSize, map: g.map };
    [s.perkOffer, s.perkRng] = offerPerks(s.perkRng, s.perks);
  }

  // Rocks: they follow the rock rule (creep in from the edges).
  const every = rockEveryAt(s, s.dealt - 1);
  const rocksDropped: number[] = [];
  if (every === null) {
    s.rockIn = null;
    s.rockTargets = [];
  } else {
    s.rockIn = s.rockIn === null ? every : Math.min(s.rockIn - 1, every);
    if (s.rockIn <= 0) {
      const land = nextRockSquares(board, state.rockCorner, phase.rocksPerDrop);
      board = board.slice();
      for (const c of land) board[c] = ROCK;
      rocksDropped.push(...land);
      s.rockIn = every;
    }
    s.rockTargets = s.rockIn <= REVEAL_ROCK_AT ? nextRockSquares(board, state.rockCorner, phase.rocksPerDrop) : [];
  }
  s.board = board;

  s.moves++;
  s.topTile = Math.max(s.topTile, placedTile, ...steps.map((st) => st.to));
  s.longestChain = Math.max(s.longestChain, steps.length);
  const rocksSmashed = steps.reduce((n, st) => n + st.smashed.length, 0);
  s.rocksSmashed += rocksSmashed;

  // Second Wind: one free board clear instead of game over.
  let over = isFull(s.board);
  let secondWind = false;
  if (over && has(s, "secondWind") && !s.secondWindUsed) {
    s.board = emptyBoard(sizeOf(s.board));
    s.rockTargets = [];
    s.secondWindUsed = true;
    secondWind = true;
    over = false;
  }

  return {
    state: { ...state, ...s, previous: core(state), over },
    placedAt: at,
    placedTile,
    steps,
    basePoints: merged.points,
    multiplier,
    points,
    phase,
    phaseChanged: phase !== prevPhase,
    grew,
    rocksDropped,
    rocksSmashed,
    toolsGained,
    novaReady,
    secondWind,
    feverStarted: fever && !wasFever,
    feverEnded,
  };
}

/** Pick one of the offered perks. */
export function choosePerk(state: GameState, perk: PerkId): GameState | null {
  if (!state.perkOffer?.includes(perk)) return null;
  return { ...state, perks: [...state.perks, perk], perkOffer: null };
}

const usable = (s: GameState, tool: Tool) => s.tools[tool] > 0 && !s.perkOffer;

/** Hammer: smash one rock or tile. Not a move (no tile dealt, rocks don't tick). Works even on a full board. */
export function useHammer(state: GameState, cell: number): GameState | null {
  if (!usable(state, "hammer") || !(state.board[cell] > 0 || state.board[cell] === ROCK)) return null;
  const board = state.board.slice();
  const wasRock = board[cell] === ROCK;
  board[cell] = 0;
  return {
    ...state,
    board,
    tools: { ...state.tools, hammer: state.tools.hammer - 1 },
    rocksSmashed: state.rocksSmashed + (wasRock ? 1 : 0),
    rockTargets: state.rockIn !== null && state.rockIn <= REVEAL_ROCK_AT ? state.rockTargets : [],
    previous: core(state),
    over: false,
  };
}

/** Bomb: clear the target square and everything around it (3×3). Not a move. Works even on a full board. */
export function useBomb(state: GameState, cell: number): GameState | null {
  if (!usable(state, "bomb") || cell < 0 || cell >= state.board.length) return null;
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
    tools: { ...state.tools, bomb: state.tools.bomb - 1 },
    rocksSmashed: state.rocksSmashed + rocks,
    previous: core(state),
    over: false,
  };
}

export interface SwapResult {
  state: GameState;
  steps: MergeStep[];
  points: number;
}

/**
 * Swap: trade two NEIGHBOURING squares (a tile with a tile, or a tile with an
 * empty square). Any merge that creates happens straight away. Not a move.
 */
export function useSwap(state: GameState, a: number, b: number): SwapResult | null {
  const size = sizeOf(state.board);
  const va = state.board[a];
  const vb = state.board[b];
  if (!usable(state, "swap") || state.over || !areAdjacent(a, b, size)) return null;
  if (va === ROCK || vb === ROCK || (va <= 0 && vb <= 0) || va === vb) return null;
  const s = core(state);
  let board = state.board.slice();
  board[a] = vb;
  board[b] = va;
  const steps: MergeStep[] = [];
  let points = 0;
  for (const cell of [b, a]) {
    if (board[cell] <= 0) continue;
    const r = resolveAt(board, cell, resolveOpts(s));
    board = r.board;
    steps.push(...r.steps);
    points += r.points;
  }
  s.board = board;
  s.score += points;
  s.tools.swap--;
  s.topTile = Math.max(s.topTile, ...steps.map((st) => st.to));
  s.rocksSmashed += steps.reduce((n, st) => n + st.smashed.length, 0);
  addCharge(s, chargeFromSteps(s, steps, false));
  if (s.rockIn !== null && s.rockIn <= REVEAL_ROCK_AT) {
    s.rockTargets = nextRockSquares(board, state.rockCorner, phaseOf(s).rocksPerDrop);
  }
  return { state: { ...state, ...s, previous: core(state), over: false }, steps, points };
}

/** Supernova points for clearing this board: every tile scores value² × 15, every rock 25. */
export function novaPoints(board: Board): number {
  return board.reduce((sum, v) => sum + (v > 0 ? v * v * NOVA_TILE_POINTS : v === ROCK ? ROCK_POINTS : 0), 0);
}

export function canNova(state: GameState): boolean {
  return state.nova >= state.novaCost && !state.perkOffer && state.board.some((v) => v !== 0);
}

/** Supernova: clear the WHOLE board and score every tile on it. Each use costs more charge. Not a move. */
export function useNova(state: GameState): { state: GameState; points: number } | null {
  if (!canNova(state)) return null;
  const points = novaPoints(state.board);
  const rocks = state.board.filter((v) => v === ROCK).length;
  const board = emptyBoard(sizeOf(state.board));
  return {
    points,
    state: {
      ...state,
      board,
      score: state.score + points,
      rocksSmashed: state.rocksSmashed + rocks,
      nova: 0,
      novaCost: state.novaCost + NOVA_COST_STEP,
      novasUsed: state.novasUsed + 1,
      rockTargets: state.rockIn !== null && state.rockIn <= REVEAL_ROCK_AT ? nextRockSquares(board, state.rockCorner, phaseOf(state).rocksPerDrop) : [],
      previous: core(state),
      over: false,
    },
  };
}

export function canUndo(state: GameState): boolean {
  return state.undosLeft > 0 && state.previous !== null;
}

export function undo(state: GameState): GameState | null {
  if (!canUndo(state)) return null;
  return { ...state, ...structuredClone(state.previous!), undosLeft: state.undosLeft - 1, previous: null, over: false };
}

/** Daily puzzle number, counting from launch day (Daily #1 = 1 Dec 2026). */
export const LAUNCH_DAY = new Date(2026, 11, 1);
export function dailyNumber(date: Date): number {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - LAUNCH_DAY.getTime()) / 86_400_000) + 1;
}

/** Daily seed: the local calendar date as YYYYMMDD, same for everyone that day. */
export function dailySeed(date: Date): RngState {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Consecutive-day streak ending on `today`, given the daily numbers the player has solved. */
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
