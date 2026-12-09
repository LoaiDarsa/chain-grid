/**
 * Board rules. Pure functions only: no DOM, no randomness, no globals.
 *
 * The board is a flat, square array (size×size) of cells: 0 = empty,
 * ROCK (-1) = rock, n > 0 = a tile. The size is derived from the length, so
 * the board can grow during a run (5×5 → 6×6 → 7×7).
 *
 * Rule: after placing a tile, if it is part of a connected group
 * (up/down/left/right) of MIN_GROUP+ equal tiles, the whole group merges into
 * ONE tile of value+1 at the placed cell. That can chain. Every merge smashes
 * the rocks touching the square where the merged tile lands (also diagonally,
 * with the Rock Breaker perk).
 */
export const START_SIZE = 5;
export const MIN_GROUP = 3;
export const ROCK = -1;
export const ROCK_POINTS = 25;

export type Board = number[];

export interface MergeStep {
  /** Every cell in the merging group, including `at`. */
  group: number[];
  /** Cell where the merged tile ends up (always the placed cell). */
  at: number;
  from: number;
  to: number;
  /** 1 for the first merge of a move, 2 for the second, and so on. */
  chain: number;
  /** Rocks smashed by this merge. */
  smashed: number[];
  points: number;
}

export interface PlaceResult {
  board: Board;
  steps: MergeStep[];
  points: number;
}

export interface ResolveOptions {
  /** Rock Breaker perk: also smash rocks diagonal to the landing square. */
  smashDiagonal?: boolean;
}

export function sizeOf(board: Board): number {
  return Math.round(Math.sqrt(board.length));
}

export function emptyBoard(size = START_SIZE): Board {
  return Array(size * size).fill(0);
}

export function neighbors(i: number, size: number): number[] {
  const r = Math.floor(i / size);
  const c = i % size;
  const out: number[] = [];
  if (r > 0) out.push(i - size);
  if (r < size - 1) out.push(i + size);
  if (c > 0) out.push(i - 1);
  if (c < size - 1) out.push(i + 1);
  return out;
}

/** The up-to-4 diagonal neighbours of a cell. */
export function diagonals(i: number, size: number): number[] {
  const r = Math.floor(i / size);
  const c = i % size;
  const out: number[] = [];
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < size && cc >= 0 && cc < size) out.push(rr * size + cc);
  }
  return out;
}

/** The cell plus everything around it (up to a 3×3 square), for the Bomb. */
export function blastArea(i: number, size: number): number[] {
  return [i, ...neighbors(i, size), ...diagonals(i, size)].sort((a, b) => a - b);
}

/** All cells connected to `start` that hold the same tile value (flood fill). */
export function connectedGroup(board: Board, start: number): number[] {
  const value = board[start];
  if (value <= 0) return [];
  const size = sizeOf(board);
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const cell = stack.pop()!;
    for (const n of neighbors(cell, size)) {
      if (!seen.has(n) && board[n] === value) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export function scoreFor(to: number, groupSize: number, chain: number): number {
  return to * groupSize * 10 * chain;
}

export function placeAndResolve(board: Board, at: number, tile: number, opts: ResolveOptions = {}): PlaceResult {
  if (at < 0 || at >= board.length || board[at] !== 0) {
    throw new Error(`Cell ${at} is not empty`);
  }
  const size = sizeOf(board);
  const next = board.slice();
  next[at] = tile;
  const steps: MergeStep[] = [];
  let points = 0;

  for (let chain = 1; ; chain++) {
    const group = connectedGroup(next, at);
    if (group.length < MIN_GROUP) break;
    const from = next[at];
    const to = from + 1;
    const around = opts.smashDiagonal ? [...neighbors(at, size), ...diagonals(at, size)] : neighbors(at, size);
    const smashed = around.filter((n) => next[n] === ROCK).sort((a, b) => a - b);
    for (const cell of group) next[cell] = 0;
    for (const cell of smashed) next[cell] = 0;
    next[at] = to;
    const p = scoreFor(to, group.length, chain) + smashed.length * ROCK_POINTS;
    points += p;
    steps.push({ group, at, from, to, chain, smashed, points: p });
  }
  return { board: next, steps, points };
}

export function emptyCells(board: Board): number[] {
  const out: number[] = [];
  board.forEach((v, i) => {
    if (v === 0) out.push(i);
  });
  return out;
}

export function isFull(board: Board): boolean {
  return board.every((v) => v !== 0);
}

/**
 * Grow a board to `newSize`, keeping every cell. The old board is placed at
 * row/column offset (`offset`, `offset`); new cells are empty.
 * Returns the new board and a function mapping old cell indexes to new ones.
 */
export function growBoard(board: Board, newSize: number, offset: number): { board: Board; map: (i: number) => number } {
  const old = sizeOf(board);
  if (newSize < old || offset < 0 || offset + old > newSize) throw new Error("Invalid growth");
  const map = (i: number) => (Math.floor(i / old) + offset) * newSize + (i % old) + offset;
  const next = emptyBoard(newSize);
  board.forEach((v, i) => (next[map(i)] = v));
  return { board: next, map };
}
