/**
 * Board rules. Pure functions only: no DOM, no randomness, no globals.
 *
 * The board is a flat array of SIZE*SIZE cells: 0 = empty, ROCK (-1) = rock,
 * n > 0 = a tile. Rule: after placing a tile, if it is part of a connected
 * group (up/down/left/right) of MIN_GROUP+ equal tiles, the whole group merges
 * into ONE tile of value+1 at the placed cell. That can chain. Every merge
 * smashes the rocks touching the square where the merged tile lands.
 */
export const SIZE = 5;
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

export function emptyBoard(): Board {
  return Array(SIZE * SIZE).fill(0);
}

export function neighbors(i: number): number[] {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const out: number[] = [];
  if (r > 0) out.push(i - SIZE);
  if (r < SIZE - 1) out.push(i + SIZE);
  if (c > 0) out.push(i - 1);
  if (c < SIZE - 1) out.push(i + 1);
  return out;
}

/** All cells connected to `start` that hold the same tile value (flood fill). */
export function connectedGroup(board: Board, start: number): number[] {
  const value = board[start];
  if (value <= 0) return [];
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const cell = stack.pop()!;
    for (const n of neighbors(cell)) {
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

export function placeAndResolve(board: Board, at: number, tile: number): PlaceResult {
  if (at < 0 || at >= SIZE * SIZE || board[at] !== 0) {
    throw new Error(`Cell ${at} is not empty`);
  }
  const next = board.slice();
  next[at] = tile;
  const steps: MergeStep[] = [];
  let points = 0;

  for (let chain = 1; ; chain++) {
    const group = connectedGroup(next, at);
    if (group.length < MIN_GROUP) break;
    const from = next[at];
    const to = from + 1;
    const smashed = neighbors(at).filter((n) => next[n] === ROCK).sort((a, b) => a - b);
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
