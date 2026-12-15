/**
 * Board rules. Pure functions only: no DOM, no randomness, no globals.
 *
 * The board is a flat, square array (size×size) of cells: 0 = empty,
 * ROCK (-1) = rock, n > 0 = a tile. The size is derived from the length, so
 * the board can grow during a run (5×5 → 6×6 → 7×7).
 *
 * Rule: when a tile lands (placed or swapped), if it is part of a connected
 * group (up/down/left/right) of MIN_GROUP+ equal tiles, the whole group merges
 * into ONE tile of value+1 where it landed. That can chain. Every merge hits
 * the rocks touching any of the merging tiles (players expect "merge next to a rock"
 * to break it, wherever the new tile lands): a rock breaks, a numbered rock (ROCK2)
 * cracks into a plain rock. Each merge hits a rock at most once.
 */
export const START_SIZE = 5;
export const MIN_GROUP = 3;
export const ROCK = -1;
/** A hole in a shaped puzzle board: not part of the board at all (never filled, merged or smashed). */
export const VOID = -2;
/** A numbered rock (puzzles): it takes two hits. The first merge next to it cracks it into a plain ROCK. */
export const ROCK2 = -3;
/** Any kind of rock. */
export const isRock = (v: number) => v === ROCK || v === ROCK2;
export const ROCK_POINTS = 25;

export type Board = number[];

export interface MergeStep {
  /** Every cell in the merging group, including `at`. */
  group: number[];
  /** Cell where the merged tile ends up. */
  at: number;
  from: number;
  to: number;
  /** 1 for the first merge of a move, 2 for the second, and so on. */
  chain: number;
  /** Rocks smashed by this merge. */
  smashed: number[];
  /** Numbered rocks this merge cracked (they are plain rocks now). */
  cracked: number[];
  points: number;
}

export interface PlaceResult {
  board: Board;
  steps: MergeStep[];
  points: number;
}

export interface ResolveOptions {
  /** Merge Master perk: groups of 4+ jump two numbers instead of one. */
  bigJump?: boolean;
  /** Rock points multiplier (Rock Crusher perk doubles them). */
  rockPoints?: number;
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

export function areAdjacent(a: number, b: number, size: number): boolean {
  return neighbors(a, size).includes(b);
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

/** Resolve merges starting from a tile that already sits at `at` (after a placement or a swap). */
export function resolveAt(board: Board, at: number, opts: ResolveOptions = {}): PlaceResult {
  const size = sizeOf(board);
  const next = board.slice();
  const steps: MergeStep[] = [];
  let points = 0;
  const rockPts = opts.rockPoints ?? ROCK_POINTS;
  for (let chain = 1; next[at] > 0; chain++) {
    const group = connectedGroup(next, at);
    if (group.length < MIN_GROUP) break;
    const from = next[at];
    const to = from + (opts.bigJump && group.length >= 4 ? 2 : 1);
    const touched = [...new Set(group.flatMap((cell) => neighbors(cell, size)))].sort((a, b) => a - b);
    const smashed = touched.filter((n) => next[n] === ROCK);
    const cracked = touched.filter((n) => next[n] === ROCK2);
    for (const cell of group) next[cell] = 0;
    for (const cell of smashed) next[cell] = 0;
    for (const cell of cracked) next[cell] = ROCK;
    next[at] = to;
    const p = scoreFor(to, group.length, chain) + (smashed.length + cracked.length) * rockPts;
    points += p;
    steps.push({ group, at, from, to, chain, smashed, cracked, points: p });
  }
  return { board: next, steps, points };
}

export function placeAndResolve(board: Board, at: number, tile: number, opts: ResolveOptions = {}): PlaceResult {
  if (at < 0 || at >= board.length || board[at] !== 0) {
    throw new Error(`Cell ${at} is not empty`);
  }
  const placed = board.slice();
  placed[at] = tile;
  return resolveAt(placed, at, opts);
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

/**
 * The rock rule: rocks creep in from the edges. Squares are ranked ring by
 * ring (outer edge first), and within a ring clockwise from a starting corner.
 * A rock always lands on the FIRST EMPTY square in that order, so the wall
 * grows predictably around the border, refills gaps you smash first, and only
 * moves inward once a ring is full. It never looks at your tiles' numbers.
 */
export function rockOrder(size: number, corner: number): number[] {
  const order: number[] = [];
  for (let d = 0; d < Math.ceil(size / 2); d++) {
    const lo = d;
    const hi = size - 1 - d;
    const ring: number[] = [];
    if (lo === hi) ring.push(lo * size + lo);
    else {
      for (let c = lo; c < hi; c++) ring.push(lo * size + c); // top, left→right
      for (let r = lo; r < hi; r++) ring.push(r * size + hi); // right, top→bottom
      for (let c = hi; c > lo; c--) ring.push(hi * size + c); // bottom, right→left
      for (let r = hi; r > lo; r--) ring.push(r * size + lo); // left, bottom→top
    }
    const shift = ring.length > 1 ? ((corner % 4) * ring.length) / 4 : 0;
    order.push(...ring.slice(shift), ...ring.slice(0, shift));
  }
  return order;
}

/** The next `count` squares where rocks will land, by the rock rule (skipping `exclude`). */
export function nextRockSquares(board: Board, corner: number, count: number, exclude: number[] = []): number[] {
  const out: number[] = [];
  for (const cell of rockOrder(sizeOf(board), corner)) {
    if (out.length >= count) break;
    if (board[cell] === 0 && !exclude.includes(cell)) out.push(cell);
  }
  return out;
}
