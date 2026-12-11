import { nextRandom, type RngState } from "./rng";

/**
 * The Fair Dealer and the pacing director (Endless mode).
 *
 * Pacing moves in WAVES, like a heartbeat: Calm → Build-up → Rush → Breather,
 * then the next wave starts a little harder. Everything here depends only on
 * the deal index (how many tiles have been dealt), never on the board, the
 * score, the player's choices or ads. So the tiles you get for a seed are
 * always the same, whatever you do (tested in tests/engine.test.ts), and the
 * whole schedule can be shown to players.
 *
 * Changing this schedule is a product decision: record it in DECISIONS.md and
 * re-run `npm run sim`.
 */
export type Odds = ReadonlyArray<readonly [tile: number, chance: number]>;
export type PhaseName = "calm" | "build" | "rush" | "breather";

export interface Phase {
  wave: number;
  name: PhaseName;
  /** First deal index of this phase (inclusive) and end (exclusive). */
  fromDeal: number;
  toDeal: number;
  odds: Odds;
  /** A rock drops every this many moves during this phase, or null for no rocks. */
  rockEvery: number | null;
  rocksPerDrop: number;
  /** Board width/height during this wave. */
  boardSize: number;
}

/**
 * Tile mix for a difficulty d (0 = gentle). Tiles 1..top where top = 3 + d,
 * each number `flat` times as likely as the one below it. Higher d deals a
 * wider spread of numbers, which match less often, so the board clogs.
 * Rounded to whole percents that add up to exactly 100.
 */
export function oddsFor(d: number): Odds {
  const top = Math.min(3 + Math.floor(Math.max(d, 0)), 10);
  const flat = Math.min(0.7 + 0.04 * Math.max(d, 0), 0.95);
  const weights = Array.from({ length: top }, (_, i) => flat ** i);
  const sum = weights.reduce((x, y) => x + y, 0);
  const pct = weights.map((x) => Math.max(1, Math.round((x / sum) * 100)));
  pct[0] += 100 - pct.reduce((x, y) => x + y, 0);
  return pct.map((p, i) => [i + 1, p / 100] as const);
}

export const PHASE_LABEL: Record<PhaseName, string> = { calm: "Calm", build: "Build-up", rush: "Rush", breather: "Breather" };

/**
 * The phases of one wave. Each wave: Calm (no rocks, easier tiles), Build-up
 * (rocks start), Rush (fast rocks, hardest tiles), Breather (no rocks, easy
 * tiles). Every wave the Build-up and Rush get tougher and the quiet phases a
 * little shorter, so the pressure peaks higher each time.
 */
export function wavePhases(wave: number, fromDeal: number): Phase[] {
  const w = wave;
  const boardSize = w === 0 ? 5 : w < 3 ? 6 : 7;
  const lengths: Record<PhaseName, number> = {
    calm: w === 0 ? 6 : w < 3 ? 4 : 3,
    build: 5,
    rush: 5 + Math.min(w, 3),
    breather: 3,
  };
  const spec: Record<PhaseName, Pick<Phase, "odds" | "rockEvery" | "rocksPerDrop">> = {
    calm: { odds: oddsFor(0.5 * w), rockEvery: null, rocksPerDrop: 1 },
    build: { odds: oddsFor(0.4 + 0.7 * w), rockEvery: Math.max(5 - w, 2), rocksPerDrop: w < 5 ? 1 : 2 },
    rush: { odds: oddsFor(1 + 0.8 * w), rockEvery: w < 2 ? 3 : w < 3 ? 2 : 1, rocksPerDrop: w < 4 ? 1 : w < 6 ? 2 : 3 },
    breather: { odds: oddsFor(0.4 * w), rockEvery: null, rocksPerDrop: 1 },
  };
  const out: Phase[] = [];
  let at = fromDeal;
  for (const name of ["calm", "build", "rush", "breather"] as PhaseName[]) {
    out.push({ wave, name, fromDeal: at, toDeal: at + lengths[name], boardSize, ...spec[name] });
    at += lengths[name];
  }
  return out;
}

const cache: Phase[] = [];
/** The phase in effect for a given deal index. */
export function phaseAt(dealIndex: number): Phase {
  while (!cache.length || cache[cache.length - 1].toDeal <= dealIndex) {
    const last = cache[cache.length - 1];
    cache.push(...wavePhases(last ? last.wave + 1 : 0, last ? last.toDeal : 0));
  }
  return cache.find((p) => dealIndex >= p.fromDeal && dealIndex < p.toDeal)!;
}

/** The phase after the one in effect at `dealIndex`. */
export function nextPhase(dealIndex: number): Phase {
  return phaseAt(phaseAt(dealIndex).toDeal);
}

export function dealTile(state: RngState, dealIndex: number): [tile: number, next: RngState] {
  const [r, next] = nextRandom(state);
  const { odds } = phaseAt(dealIndex);
  let acc = 0;
  for (const [tile, chance] of odds) {
    acc += chance;
    if (r < acc) return [tile, next];
  }
  return [odds[odds.length - 1][0], next];
}
