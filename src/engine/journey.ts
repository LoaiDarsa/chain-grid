/**
 * Journey: a road of puzzle levels grouped into worlds of 10.
 *
 * Every level is designed, not rolled at play time:
 *  - Each world follows the same rhythm (like Royal Match): learn → ramp →
 *    Hard → easy breather → ramp → Super Hard → victory lap.
 *  - Since Dec 15 (testers: "boring", "lost with the goals"), levels are long (10-24 moves, the next 3 tiles shown)
 *    and a world keeps ONE goal: Make the target number for the first worlds, then one new goal or obstacle per world.
 *  - The first level of the early worlds is hand-made (src/engine/handmade.ts).
 *  - The rest come from the offline level builder (scripts/levelgen), which
 *    generates hundreds of candidates per level and keeps the one that follows
 *    the design rules and best matches the level's target difficulty, measured
 *    by a simulated player's success rate over 400 attempts.
 *  - The result ships in levels.json; the same puzzle every time you play it.
 */
import type { GoalKind } from "./puzzle";
import type { LevelLabel } from "./chests";

export const LEVELS_PER_WORLD = 10;
/** Levels shipped so far. More get added in updates. */
export const TOTAL_LEVELS = 200;

export interface World {
  /** 0-based. */
  index: number;
  name: string;
  /** The new idea this world adds, shown when you enter it. */
  intro: string;
  color: string;
  icon: "tileUp" | "smash" | "chain" | "room" | "target" | "star" | "glow" | "rock2" | "walls";
}

/**
 * The worlds climb a staircase (like Candy Crush's blockers), slowly: each world keeps one goal for all its levels and
 * adds one new thing. Testers got lost when goals changed every few levels (Dec 15).
 */
const NAMED: Omit<World, "index">[] = [
  { name: "First Merges", intro: "Three touching equal numbers merge into the next number. Make the target number before you run out of moves.", color: "#7be0b5", icon: "tileUp" },
  { name: "Rock Garden", intro: "Rocks take up space. A merge right next to a rock smashes it.", color: "#b8b0c4", icon: "smash" },
  { name: "Rock Smash", intro: "New goal: smash every rock. Merge right next to them.", color: "#ff9bd0", icon: "smash" },
  { name: "Light Up", intro: "New goal: glowing squares draw a picture. A merge lights the squares its tiles sit on. Light them all.", color: "#ffd84d", icon: "glow" },
  { name: "Stone Wall", intro: "Numbered rocks take two hits: the first merge next to one cracks it, the next one breaks it.", color: "#c9a27a", icon: "rock2" },
  { name: "Rooms", intro: "Walls split the board into rooms. Tiles only merge with tiles they touch.", color: "#6cc6ff", icon: "walls" },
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

/** The role a level plays in its world's rhythm. */
export type Slot = "intro" | "easy" | "medium" | "hard" | "breather" | "superhard" | "victory";
const RHYTHM: Slot[] = ["intro", "easy", "easy", "medium", "hard", "breather", "medium", "medium", "superhard", "victory"];

export function slotOf(level: number): Slot {
  const w = Math.floor((level - 1) / LEVELS_PER_WORLD);
  const slot = RHYTHM[stepInWorld(level)];
  // World 1 builds up to one Hard level (its 9th); Super Hard waits for world 3.
  if (w === 0 && slot === "hard") return "medium";
  if (w <= 1 && slot === "superhard") return "hard";
  return slot;
}

export function labelOf(level: number): LevelLabel {
  const slot = slotOf(level);
  return slot === "hard" ? "hard" : slot === "superhard" ? "superhard" : "normal";
}

/** Everything the level builder needs to make one level (long levels, Dec 15). */
export interface LevelPlan {
  level: number;
  slot: Slot;
  size: 5 | 6;
  /** The level's one goal (a list for the tests and older code). */
  kinds: GoalKind[];
  /** "Make a N": the builder picks N in this range (gentler levels end up with the smaller one). */
  tile: [number, number];
  /** Move limit range (the queue length); for "make" the builder sizes it from the tiles needed. */
  moves: [number, number];
  /** The fair dealer's bag: how many 1s, 2s, 3s, 4s each bag holds. */
  bag: [number, number, number, number];
  /** Mirrored pairs of equal tiles waiting on the start board. */
  pairs: number;
  /** Biggest tile on the start board. */
  maxBoard: number;
  /** Rocks on the board (obstacles, or the goal), and how many of them take two hits. */
  rocks: number;
  rock2: number;
  /** Board shape: 0 full, 1 cut corners, 7-11 walls (rooms). */
  shape: number;
  /** Preferred mirror line: 0 left-right, 1 top-bottom, 2 half turn, 3 diagonal, 4 other diagonal. */
  sym: number;
  /** Picture for a glow level, or -1. */
  mask: number;
  /** Target win rate and 3-star rate of the simulated player over 400 attempts. */
  target: number;
  target3: number;
  seed: number;
}

const TARGET: Record<Slot, (w: number) => number> = {
  intro: () => 0.92,
  // Dec 14: easy and medium lowered (were 0.82 and 0.62 at the start). The simulated player can't plan ahead,
  // so a person who reads the whole queue found levels 1-14 far too easy.
  easy: (w) => Math.max(0.64, 0.74 - 0.01 * w),
  medium: (w) => Math.max(0.4, 0.54 - 0.015 * w),
  hard: (w) => Math.max(0.22, 0.36 - 0.01 * w),
  breather: () => 0.86,
  superhard: (w) => Math.max(0.1, 0.2 - 0.006 * w),
  victory: () => 0.88,
};

/**
 * 3-star rates per slot (Dec 2026 difficulty pass). Before this, only the win rate followed the rhythm and 3 stars
 * were a lottery: 0-3% on some breathers, 50%+ on some medium levels. Now stars follow the rhythm too:
 * easy and breather levels give 3 stars often, Hard rarely, Super Hard is the real test.
 */
const TARGET3: Record<Slot, (w: number) => number> = {
  intro: () => 0.55,
  easy: (w) => Math.max(0.25, 0.45 - 0.05 * w),
  medium: (w) => Math.max(0.12, 0.22 - 0.03 * w),
  hard: () => 0.08,
  breather: () => 0.5,
  superhard: () => 0.03,
  victory: () => 0.5,
};
/** Levels built with star targets: all of them since the designed-levels rebuild (Dec 15). */
export const STAR_TUNED_UNTIL = TOTAL_LEVELS;

export const levelSeed = (level: number) => (Math.imul(level, 0x9e3779b1) ^ 0x51ed270b) >>> 0;

export function levelPlan(level: number): LevelPlan {
  const w = Math.floor((level - 1) / LEVELS_PER_WORLD);
  const k = stepInWorld(level);
  const slot = slotOf(level);
  const summit = w >= NAMED.length;
  const tough = slot === "hard" || slot === "superhard";
  const gentle = slot === "intro" || slot === "breather" || slot === "victory";
  const seed = levelSeed(level);

  // One goal per world; Summit worlds mix the goals one per level (make most often).
  const SUMMIT_GOALS: GoalKind[] = ["make", "make", "rocks", "make", "glow", "make", "rocks", "make", "make", "glow"];
  const goal: GoalKind = !summit ? (["make", "make", "rocks", "glow", "make", "make"] as GoalKind[])[w] : SUMMIT_GOALS[k];
  const size: 5 | 6 = summit && k % 2 === 1 && goal === "make" ? 6 : 5;

  // The target number climbs slowly: 4s in world 1, 5s on Hard levels, then 5s, then 6s on the big boards.
  const tile: [number, number] =
    w === 0 ? (tough ? [4, 5] : [4, 4])
    : !summit ? (gentle ? [4, 5] : tough ? [5, 5] : [4, 5])
    : size === 6 ? (tough ? [6, 6] : [5, 6]) : (gentle ? [4, 5] : [5, 5]);
  // Long enough to play, not just solve (testers: "too short"): at least 10 moves.
  const moves: [number, number] = goal === "make" ? [10, size === 6 ? 30 : 24] : tough ? [12, 20] : [10, 16];
  const bag: [number, number, number, number] = w < 4 ? [3, 2, 1, 0] : !summit ? [2, 2, 2, 0] : size === 6 && tough ? [2, 2, 1, 1] : [2, 2, 2, 0];

  // Obstacles: rocks from world 2, numbered rocks from world 5, walls in world 6; Summit mixes them by rule.
  const rocksGoal = goal === "rocks";
  const obstacles = w === 1 || w === 4 || (summit && k % 3 !== 0);
  const rocks = rocksGoal ? 4 + (slot === "superhard" ? 4 : tough ? 2 : 0) : obstacles ? (gentle ? 2 : 2 + (tough ? 2 : 0)) : 0;
  const rock2 = (w === 4 || (summit && tough) || (rocksGoal && slot === "superhard")) && rocks ? (tough ? 2 : 1) : 0;
  const ROOMS = [7, 8, 9, 10, 11, 7, 10, 8, 9, 11];
  const shape = w === 5 ? ROOMS[k] : goal === "glow" || size === 6 ? 0 : summit && k % 4 === 2 ? 1 : 0;
  const ROOM_SYM: Record<number, number> = { 7: 0, 8: 1, 9: 2, 10: 0, 11: 0 };
  // Light Up pictures: plus, T, arrow, heart, ring, H, two bars, U (and stairs, no mirror). Summit reuses them.
  const PICTURES = [0, 0, 4, 3, 2, 1, 5, 8, 6, 0];
  const PICTURE_SYM = [0, 0, 0, 0, 0, 0, 0, 5, 1, 0];
  const mask = goal === "glow" ? PICTURES[(k + (summit ? w : 0)) % PICTURES.length] : -1;
  const SYMS = w === 0 ? [0, 1] : [0, 2, 1, 3, 4];
  const sym = w === 5 ? ROOM_SYM[shape] : goal === "glow" ? PICTURE_SYM[mask] : size === 6 ? 3 + (k % 2) : SYMS[k % SYMS.length];

  return {
    level,
    slot,
    size,
    kinds: [goal],
    tile,
    moves,
    bag,
    pairs: size === 6 ? 4 : gentle ? 2 : 3,
    maxBoard: w === 0 ? 2 : summit ? 3 : tough ? 3 : 2,
    rocks,
    rock2,
    shape,
    sym,
    mask,
    target: TARGET[slot](w),
    target3: TARGET3[slot](w),
    seed,
  };
}

/** Total stars and how far along the road a player is. `stars[i]` is level i+1's best (0 = not solved). */
export function journeyProgress(stars: readonly number[]) {
  let solved = 0;
  while (solved < stars.length && stars[solved] > 0) solved++;
  return { total: stars.reduce((a, b) => a + (b || 0), 0), next: solved + 1 };
}

/** A level can be played once the one before it is solved. */
export const isOpen = (stars: readonly number[], level: number) =>
  level <= TOTAL_LEVELS && (level === 1 || (stars[level - 2] ?? 0) > 0);
