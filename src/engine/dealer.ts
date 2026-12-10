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

// Tile mixes for tiles 1..6. Harder mixes have fewer small tiles.
const EASY = [0.45, 0.4, 0.15, 0, 0, 0];
const MID = [0.34, 0.33, 0.21, 0.12, 0, 0];
const HARD = [0.25, 0.26, 0.23, 0.16, 0.1, 0];
const BRUTAL = [0.2, 0.22, 0.22, 0.18, 0.12, 0.06];

/** Blend two mixes and round to whole percents that add up to exactly 100. */
function mix(a: number[], b: number[], t: number): Odds {
  const raw = a.map((x, i) => x + (b[i] - x) * Math.min(Math.max(t, 0), 1));
  const pct = raw.map((x) => Math.round(x * 100));
  const fix = 100 - pct.reduce((s, x) => s + x, 0);
  pct[0] += fix;
  return pct.flatMap((p, i) => (p > 0 ? [[i + 1, p / 100] as const] : []));
}
/** Difficulty d: 0 = MID … 1 = HARD … 2 = BRUTAL. */
const ramp = (d: number): Odds => (d <= 1 ? mix(MID, HARD, d) : mix(HARD, BRUTAL, d - 1));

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
    calm: w === 0 ? 8 : w < 3 ? 5 : 4,
    build: 6,
    rush: 5 + Math.min(w, 3),
    breather: w < 2 ? 4 : 3,
  };
  const spec: Record<PhaseName, Pick<Phase, "odds" | "rockEvery" | "rocksPerDrop">> = {
    calm: { odds: w === 0 ? mix(EASY, MID, 0) : mix(EASY, MID, 0.4 * w), rockEvery: null, rocksPerDrop: 1 },
    build: { odds: ramp(0.2 + 0.45 * w), rockEvery: Math.max(3 - w, 1), rocksPerDrop: w >= 3 ? 2 : 1 },
    rush: { odds: ramp(0.7 + 0.45 * w), rockEvery: w === 0 ? 2 : 1, rocksPerDrop: w < 2 ? 1 : w < 3 ? 2 : 3 },
    breather: { odds: mix(EASY, MID, Math.min(0.2 * w, 1)), rockEvery: null, rocksPerDrop: 1 },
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
