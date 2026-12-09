/**
 * Trophies: long-term goals that persist across games (the "long horizon" in
 * our goal design). Stored per browser.
 */
import { load, save } from "./storage";

export interface LifetimeStats {
  games: number;
  bestTile: number;
  maxLevel: number;
  maxBoard: number;
  rocksTotal: number;
  goalsTotal: number;
  bestChain: number;
  bestStreak: number;
  dayStreak: number;
}

/** What happened in the current game so far. */
export interface RunStats {
  topTile: number;
  level: number;
  board: number;
  rocks: number;
  goals: number;
  chain: number;
  streak: number;
}

interface Trophy {
  id: string;
  name: string;
  text: string;
  done: (l: LifetimeStats, r: RunStats) => boolean;
  /** Progress for display: [current, target]. */
  progress?: (l: LifetimeStats) => [number, number];
}

export const TROPHIES: Trophy[] = [
  { id: "t4", name: "Getting started", text: "Make a 4", done: (l, r) => Math.max(l.bestTile, r.topTile) >= 4 },
  { id: "t5", name: "High five", text: "Make a 5", done: (l, r) => Math.max(l.bestTile, r.topTile) >= 5 },
  { id: "t6", name: "Six appeal", text: "Make a 6", done: (l, r) => Math.max(l.bestTile, r.topTile) >= 6 },
  { id: "t7", name: "Lucky seven", text: "Make a 7", done: (l, r) => Math.max(l.bestTile, r.topTile) >= 7 },
  { id: "grow", name: "Room to grow", text: "See the board grow", done: (l, r) => Math.max(l.maxBoard, r.board) >= 6 },
  { id: "big", name: "Big board", text: "Reach the 7×7 board", done: (l, r) => Math.max(l.maxBoard, r.board) >= 7 },
  { id: "storm", name: "Storm chaser", text: "Reach the rock storm (Level 6)", done: (l, r) => Math.max(l.maxLevel, r.level) >= 6 },
  { id: "chain3", name: "Chain reaction", text: "Chain ×3 in one move", done: (l, r) => Math.max(l.bestChain, r.chain) >= 3 },
  { id: "hot", name: "On fire", text: "Reach a ×3 streak (6 merges in a row)", done: (l, r) => Math.max(l.bestStreak, r.streak) >= 6 },
  { id: "rock10", name: "Demolition", text: "Smash 10 rocks in one game", done: (_l, r) => r.rocks >= 10 },
  {
    id: "rock100",
    name: "Quarry boss",
    text: "Smash 100 rocks in total",
    done: (l, r) => l.rocksTotal + r.rocks >= 100,
    progress: (l) => [l.rocksTotal, 100],
  },
  { id: "goal3", name: "Busy bee", text: "Complete 3 goals in one game", done: (_l, r) => r.goals >= 3 },
  {
    id: "goal50",
    name: "Goal getter",
    text: "Complete 50 goals in total",
    done: (l, r) => l.goalsTotal + r.goals >= 50,
    progress: (l) => [l.goalsTotal, 50],
  },
  { id: "days3", name: "Habit forming", text: "Play the Daily 3 days in a row", done: (l) => l.dayStreak >= 3, progress: (l) => [l.dayStreak, 3] },
  { id: "days7", name: "Week warrior", text: "Play the Daily 7 days in a row", done: (l) => l.dayStreak >= 7, progress: (l) => [l.dayStreak, 7] },
];

const EMPTY: LifetimeStats = { games: 0, bestTile: 0, maxLevel: 0, maxBoard: 5, rocksTotal: 0, goalsTotal: 0, bestChain: 0, bestStreak: 0, dayStreak: 0 };

export function loadLifetime(): LifetimeStats {
  return { ...EMPTY, ...load<Partial<LifetimeStats>>("lifetime", {}) };
}

export function unlockedIds(): string[] {
  return load<string[]>("trophies", []);
}

/** Check for newly earned trophies; saves and returns them. */
export function checkTrophies(l: LifetimeStats, r: RunStats): Trophy[] {
  const have = new Set(unlockedIds());
  const fresh = TROPHIES.filter((t) => !have.has(t.id) && t.done(l, r));
  if (fresh.length) save("trophies", [...have, ...fresh.map((t) => t.id)]);
  return fresh;
}

/**
 * Fold a finished game into the lifetime stats. If the same game was already
 * recorded (the player kept going with a Hammer), pass that earlier record as
 * `prev` so only the difference is added.
 */
export function recordGame(r: RunStats, prev: RunStats | null, dayStreak: number): LifetimeStats {
  const l = loadLifetime();
  const next: LifetimeStats = {
    games: l.games + (prev ? 0 : 1),
    bestTile: Math.max(l.bestTile, r.topTile),
    maxLevel: Math.max(l.maxLevel, r.level),
    maxBoard: Math.max(l.maxBoard, r.board),
    rocksTotal: l.rocksTotal + r.rocks - (prev?.rocks ?? 0),
    goalsTotal: l.goalsTotal + r.goals - (prev?.goals ?? 0),
    bestChain: Math.max(l.bestChain, r.chain),
    bestStreak: Math.max(l.bestStreak, r.streak),
    dayStreak: Math.max(l.dayStreak, dayStreak),
  };
  save("lifetime", next);
  return next;
}
