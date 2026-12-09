import { nextRandom, type RngState } from "./rng";

/**
 * The Fair Dealer.
 *
 * Every tile is drawn from these fixed odds and NOTHING else: not the board,
 * not the score, not the player's history, not which ad is loaded. The odds
 * are shown to players in the UI. A test in tests/engine.test.ts proves the
 * tile sequence for a seed never depends on how the player plays.
 *
 * Changing these numbers is a product decision: record it in DECISIONS.md.
 */
export const TILE_ODDS: ReadonlyArray<readonly [tile: number, chance: number]> = [
  [1, 0.5],
  [2, 0.35],
  [3, 0.15],
];

export function dealTile(state: RngState): [tile: number, next: RngState] {
  const [r, next] = nextRandom(state);
  let acc = 0;
  for (const [tile, chance] of TILE_ODDS) {
    acc += chance;
    if (r < acc) return [tile, next];
  }
  return [TILE_ODDS[TILE_ODDS.length - 1][0], next];
}
