/**
 * Journey: a road of puzzle levels grouped into worlds of 10.
 *
 * Every level is designed, not rolled at play time:
 *  - Each world follows the same rhythm (like Royal Match): learn → ramp →
 *    Hard → easy breather → ramp → Super Hard → victory lap.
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
  icon: "tileUp" | "smash" | "chain" | "room" | "target" | "star";
}

const NAMED: Omit<World, "index">[] = [
  {
    name: "First Merges",
    intro: "Tap a square to place the glowing tile. 3 touching equal numbers merge into the next number, right where you placed. You can see every tile coming, so plan ahead!",
    color: "#7be0b5",
    icon: "tileUp",
  },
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

/** Everything the level builder needs to design one level. */
export interface LevelPlan {
  level: number;
  slot: Slot;
  size: 5 | 6;
  /** Goal kinds; null = any. */
  kinds: (GoalKind | null)[];
  par: [number, number];
  /** Extra tiles beyond the longest par, so imperfect play can still win (for fewer stars). */
  spare: number;
  maxStart: number;
  density: number;
  rocks: number;
  chain: number;
  /** Board shape (0 = full square; others cut symmetric holes). */
  shape: number;
  /**
   * The board's mirror line: 0 left-right, 1 top-bottom, 2 half turn, 3 diagonal, 4 other diagonal.
   * Every level is built around one, so its tiles form a pattern (the builder may pick another that fits the shape).
   */
  sym: number;
  /** Techniques the plan may use: 0 givens and merges, 1 + setup moves, 2 + small chains inside the plan, 3 + more. */
  tech: number;
  /** May the level place one symmetric decoy (a tile the plan doesn't need, there to tempt)? */
  decoy: boolean;
  /** Target success rate of the simulated player over 400 attempts. */
  target: number;
  /** Target 3-star rate of the same player (wins within par), or -1 where only the win rate is targeted. */
  target3: number;
  /** Must the winning move be a chain? (Super Hard and victory laps end with a bang.) */
  finale: boolean;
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

  const easyish = gentle || slot === "easy";
  let kinds: (GoalKind | null)[];
  if (w === 0) kinds = ["make"];
  else if (w === 1) kinds = ["rocks"];
  else if (w === 2) kinds = ["chain"];
  else if (w === 3) kinds = [null];
  // Double Trouble: two goals every level, the gentlest pairing on the easy slots.
  else if (w === 4) kinds = easyish ? ["rocks", "make"] : k % 2 ? ["rocks", "make"] : ["make", "chain"];
  // Summit: two goals only where the rhythm asks for a challenge.
  else kinds = tough || (slot === "medium" && k % 3 === 0) ? [null, null] : [null];
  const twoGoals = kinds.length > 1;

  const size: 5 | 6 = w === 3 || (summit && k % 2 === 1) ? 6 : 5;
  const grow = Math.min(w, 8); // how far along the Journey
  const parBase: Record<Slot, [number, number]> = {
    intro: w === 0 ? [2, 3] : [3, 4],
    easy: [3, 4],
    medium: grow < 2 ? [3, 5] : [4, 6],
    hard: grow < 4 ? [4, 6] : [5, 7],
    breather: [3, 4],
    superhard: grow < 4 ? [5, 7] : [6, 8],
    victory: [3, 5],
  };
  // Shapes must map onto themselves under the level's mirror line; on 6×6 only the diagonals have a middle cell.
  const shapes = size === 5 ? [0, 1, 2, 3] : [0, 1, 4];
  // World 1 mirrors left-right and top-bottom (easiest to read), then half turns, then diagonals join in.
  const SYMS = w === 0 ? [0, 1] : w === 1 ? [0, 2, 1] : [0, 2, 3, 1, 4];
  const tech = Math.min(3, w + (tough ? 1 : 0));
  const seed = levelSeed(level);
  return {
    level,
    slot,
    size,
    kinds,
    par: parBase[slot],
    spare: w < 2 ? 3 : 2,
    maxStart: gentle || w === 0 ? 3 : slot === "easy" || twoGoals ? 3 + Math.min(Math.floor(w / 2), 1) : 3 + Math.min(Math.floor(w / 2), 2),
    density: Math.min(0.3 + 0.02 * grow + (tough ? 0.05 : 0), 0.5),
    // Extra rocks (a "smash every rock" goal always adds 2 more). Easy slots get none.
    rocks: w === 0 || easyish ? 0 : w === 1 ? (tough ? 1 : 0) : Math.min(1 + Math.floor(grow / 4) + (tough ? 1 : 0), 3),
    // Three-merge chains are for Super Hard levels, and for single-goal Hard / medium levels after world 3.
    chain: slot === "superhard" ? 3 : !easyish && !twoGoals && w >= 3 ? 3 : 2,
    shape: w === 0 && k < 3 ? 0 : shapes[seed % shapes.length],
    sym: size === 6 ? 3 + ((w + Math.floor(k / 2)) % 2) : SYMS[k % SYMS.length],
    tech: gentle ? Math.min(tech, 1) : tech,
    // From world 3 a level may hold one symmetric decoy; the builder uses it only when the level needs the temptation.
    decoy: w >= 2 && slot !== "intro",
    target: TARGET[slot](w),
    target3: level <= STAR_TUNED_UNTIL ? TARGET3[slot](w) : -1,
    finale: slot === "superhard" || slot === "victory",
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
