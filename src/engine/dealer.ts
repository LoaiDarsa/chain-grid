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
 * Pace: early levels deal small tiles (easy merges, quick wins); later levels
 * add bigger tiles so the board fills faster and tension rises.
 * Changing this schedule is a product decision: record it in DECISIONS.md.
 */
export type Odds = ReadonlyArray<readonly [tile: number, chance: number]>;

export interface Stage {
  level: number;
  /** This stage applies from this deal index onward (0 = first tile of the game). */
  fromDeal: number;
  odds: Odds;
}

export const STAGES: ReadonlyArray<Stage> = [
  { level: 1, fromDeal: 0, odds: [[1, 0.6], [2, 0.4]] },
  { level: 2, fromDeal: 18, odds: [[1, 0.5], [2, 0.35], [3, 0.15]] },
  { level: 3, fromDeal: 45, odds: [[1, 0.44], [2, 0.32], [3, 0.17], [4, 0.07]] },
  { level: 4, fromDeal: 75, odds: [[1, 0.4], [2, 0.3], [3, 0.18], [4, 0.12]] },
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
