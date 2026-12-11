/**
 * Journey: a road of puzzle levels grouped into worlds. Each world teaches one
 * new idea, levels get harder step by step, and every level is built from its
 * number (same for everyone) and checked by the solver, so it can be solved.
 *
 * Progress: 1–3 stars per level; the next level opens when you solve one.
 */
import { generateFromSpec, PUZZLE_SIZE, type GoalKind, type Puzzle, type PuzzleSpec } from "./puzzle";

export const LEVELS_PER_WORLD = 10;

export interface World {
  /** 0-based. */
  index: number;
  name: string;
  /** The new idea this world adds, shown when you enter it. */
  intro: string;
  /** Background accent for the map. */
  color: string;
  icon: "tileUp" | "smash" | "chain" | "room" | "target" | "star";
}

const NAMED: Omit<World, "index">[] = [
  { name: "First Merges", intro: "Tap a square to place the glowing tile. 3 touching equal numbers merge into the next number. You can see every tile coming, so plan ahead!", color: "#7be0b5", icon: "tileUp" },
  { name: "Rock Garden", intro: "Rocks block squares. Merge right next to a rock to smash it. Clear them all.", color: "#b8b0c4", icon: "smash" },
  { name: "Chain Reaction", intro: "One tile, several merges: line up tiles so each merge sets off the next.", color: "#b79cff", icon: "chain" },
  { name: "Wide Open", intro: "A bigger 6×6 board. More room, more ways to go wrong.", color: "#6cc6ff", icon: "room" },
  { name: "Double Trouble", intro: "Two goals in every level. Finish both to win.", color: "#ff9bd0", icon: "target" },
];

/** World i (worlds after the named ones are the Summit: everything, harder each time). */
export function worldAt(i: number): World {
  if (i < NAMED.length) return { index: i, ...NAMED[i] };
  const n = i - NAMED.length + 1;
  return {
    index: i,
    name: `Summit ${n}`,
    intro: n === 1 ? "Everything you've learned, mixed together. It keeps getting harder." : "Higher still. Tougher boards, longer plans.",
    color: ["#ffd84d", "#ffab52", "#ff7f6e", "#56d6c9"][(n - 1) % 4],
    icon: "star",
  };
}

/** Level numbers start at 1. */
export function worldOf(level: number): World {
  return worldAt(Math.floor((level - 1) / LEVELS_PER_WORLD));
}
/** Position inside its world, 0..LEVELS_PER_WORLD-1. */
export const stepInWorld = (level: number) => (level - 1) % LEVELS_PER_WORLD;

/** The recipe for a level: pure function of its number. */
export function levelSpec(level: number): PuzzleSpec {
  const w = Math.floor((level - 1) / LEVELS_PER_WORLD);
  const k = stepInWorld(level);
  const climb = Math.floor(k / 3); // 0..3 within a world
  const summit = Math.max(0, w - NAMED.length + 1); // 0 for named worlds
  let kinds: (GoalKind | null)[];
  let size = PUZZLE_SIZE;
  let lo: number;
  switch (w) {
    case 0:
      kinds = ["make"];
      lo = 2 + climb;
      break;
    case 1:
      kinds = ["rocks"];
      lo = 2 + climb;
      break;
    case 2:
      kinds = ["chain"];
      lo = 3 + climb;
      break;
    case 3:
      kinds = [null];
      size = 6;
      lo = 3 + climb;
      break;
    case 4:
      kinds = k % 2 ? ["rocks", "make"] : ["make", "chain"];
      lo = 3 + climb;
      break;
    default:
      kinds = k % 3 === 2 ? [null, null] : [null];
      size = k % 2 ? 6 : 5;
      lo = Math.min(4 + climb + Math.floor(summit / 2), 8);
  }
  const hi = lo + (w === 0 ? 1 : 2);
  const tough = Math.min(2, Math.floor((lo - 2) / 2)) as 0 | 1 | 2;
  return {
    size,
    kinds,
    par: [lo, hi],
    // Early worlds leave spare tiles; later ones are tight.
    queue: hi + (w < 2 ? 3 : 2),
    maxStart: Math.min(3 + Math.floor((w + climb) / 2), 5),
    density: Math.min(0.32 + 0.03 * w + 0.02 * climb, 0.5),
    rocks: w < 1 ? 0 : Math.min(Math.floor((w + climb) / 2), 3),
    chain: w <= 2 && k < 5 ? 2 : 3,
    tier: tough,
  };
}

/** Each level's seed: a fixed scramble of its number. */
export const levelSeed = (level: number) => (Math.imul(level, 0x9e3779b1) ^ 0x51ed270b) >>> 0;

/**
 * Build a level. Deterministic, and always solvable. Worlds keep their goal
 * types. The first BUILT_LEVELS levels are built ahead of time with many
 * attempts (`npm run levels`) and shipped in levels.json, so they open instantly.
 */
export const BUILT_LEVELS = 150;
export const BUILD_ATTEMPTS = 160;
export function generateLevel(level: number, attempts = BUILD_ATTEMPTS): Puzzle {
  return generateFromSpec(levelSeed(level), levelSpec(level), levelSpec(level).kinds.some((k) => k === null), attempts);
}

/** Total stars and how far along the road a player is. `stars[i]` is level i+1's best (0 = not solved). */
export function journeyProgress(stars: readonly number[]) {
  let solved = 0;
  while (solved < stars.length && stars[solved] > 0) solved++;
  return { total: stars.reduce((a, b) => a + b, 0), next: solved + 1 };
}

/** A level can be played once the one before it is solved. */
export const isOpen = (stars: readonly number[], level: number) => level === 1 || (stars[level - 2] ?? 0) > 0;
