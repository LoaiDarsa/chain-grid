import { nextRandom, type RngState } from "./rng";

/**
 * The Fair Dealer.
 *
 * Tiles come from a PUBLISHED schedule of odds that depends only on how many
 * tiles have been dealt so far (the "deal index"), plus the seeded RNG.
 * Nothing else: not the board, not the score, not the player's history,
 * not which ad is loaded. The schedule is shown to players in the UI.
 * tests/engine.test.ts proves the tile sequence for a seed never depends on
 * how the player plays.
 *
 * Pace and threat: levels arrive by deal index. Later levels deal bigger tiles,
 * drop rocks more often and grow the board (see game.ts). Rocks use a SEPARATE random stream,
 * so they can never change which tiles you are dealt.
 * Changing this schedule is a product decision: record it in DECISIONS.md.
 */
export type Odds = ReadonlyArray<readonly [tile: number, chance: number]>;

export interface Stage {
  level: number;
  /** This stage applies from this deal index onward (0 = first tile of the game). */
  fromDeal: number;
  odds: Odds;
  /** A rock drops every this many moves, or null for no rocks. */
  rockEvery: number | null;
  /** Board width/height during this stage. The board grows when a stage asks for a bigger size. */
  boardSize: number;
  /** How many rocks fall at once (default 1). */
  rocksPerDrop?: number;
}

export const STAGES: ReadonlyArray<Stage> = [
  { level: 1, fromDeal: 0, boardSize: 5, rockEvery: null, odds: [[1, 0.45], [2, 0.4], [3, 0.15]] },
  { level: 2, fromDeal: 10, boardSize: 5, rockEvery: 4, odds: [[1, 0.38], [2, 0.34], [3, 0.2], [4, 0.08]] },
  { level: 3, fromDeal: 22, boardSize: 6, rockEvery: 2, odds: [[1, 0.33], [2, 0.3], [3, 0.22], [4, 0.15]] },
  { level: 4, fromDeal: 40, boardSize: 6, rockEvery: 2, odds: [[1, 0.3], [2, 0.28], [3, 0.22], [4, 0.15], [5, 0.05]] },
  { level: 5, fromDeal: 60, boardSize: 7, rockEvery: 1, odds: [[1, 0.28], [2, 0.26], [3, 0.22], [4, 0.16], [5, 0.08]] },
  { level: 6, fromDeal: 80, boardSize: 7, rockEvery: 1, rocksPerDrop: 2, odds: [[1, 0.26], [2, 0.25], [3, 0.22], [4, 0.17], [5, 0.1]] },
  { level: 7, fromDeal: 105, boardSize: 7, rockEvery: 1, rocksPerDrop: 3, odds: [[1, 0.26], [2, 0.25], [3, 0.22], [4, 0.17], [5, 0.1]] },
];

export function stageFor(dealIndex: number): Stage {
  let stage = STAGES[0];
  for (const s of STAGES) if (dealIndex >= s.fromDeal) stage = s;
  return stage;
}

/** The next stage after the one in effect at `dealIndex`, or null at the top. */
export function nextStage(dealIndex: number): Stage | null {
  return STAGES.find((s) => s.fromDeal > dealIndex) ?? null;
}

export function dealTile(state: RngState, dealIndex: number): [tile: number, next: RngState] {
  const [r, next] = nextRandom(state);
  const { odds } = stageFor(dealIndex);
  let acc = 0;
  for (const [tile, chance] of odds) {
    acc += chance;
    if (r < acc) return [tile, next];
  }
  return [odds[odds.length - 1][0], next];
}

/** Pick a uniformly random cell from `cells` using the rock stream. */
export function pickCell(state: RngState, cells: number[]): [cell: number | null, next: RngState] {
  const [r, next] = nextRandom(state);
  if (!cells.length) return [null, next];
  return [cells[Math.floor(r * cells.length)], next];
}
