/**
 * Goals: short targets that pop up during a run ("Make a 4 in 12 moves").
 *
 * Research (DECISIONS.md, 2026-12-09): players stay when there is always an
 * achievable next goal; earned rewards feel better than bought ones.
 * Goals come from their own random stream and depend only on the seed and the
 * level, so everyone playing today's Daily gets the same goals in the same order.
 */
import type { MergeStep } from "./board";
import { nextRandom, type RngState } from "./rng";

export type GoalKind = "make" | "smash" | "chain" | "big" | "streak" | "score" | "room";
export type Reward = "hammer" | "swap" | "points";

export interface Goal {
  kind: GoalKind;
  target: number;
  progress: number;
  movesLeft: number;
  window: number;
  reward: Reward;
  /** Points awarded for a "points" reward. */
  bonus: number;
}

export type GoalStatus = "active" | "done" | "failed";

/** What happened on a move, as far as goals care. */
export interface MoveFacts {
  steps: MergeStep[];
  points: number;
  streak: number;
  empties: number;
}

/** Moves between one goal ending and the next appearing. */
export const GOAL_GAP = 2;
/** Moves before the first goal of a run. */
export const FIRST_GOAL_AFTER = 3;

type Pool = ReadonlyArray<readonly [GoalKind, number]>;

/** Goal pool per level: kind and target. Tuned with `npm run sim`. */
const POOLS: Record<number, Pool> = {
  1: [["make", 3], ["streak", 2], ["score", 120]],
  2: [["make", 4], ["smash", 1], ["chain", 2], ["streak", 2], ["score", 250]],
  3: [["make", 4], ["smash", 2], ["chain", 2], ["big", 4], ["streak", 3], ["score", 400], ["room", 14]],
  4: [["make", 5], ["smash", 2], ["chain", 2], ["big", 4], ["streak", 3], ["score", 600], ["room", 14]],
  5: [["make", 5], ["smash", 3], ["chain", 2], ["big", 4], ["streak", 3], ["score", 800], ["room", 20]],
};
const WINDOW: Record<number, number> = { 1: 10, 2: 12, 3: 12, 4: 12, 5: 12 };
const REWARDS: Reward[] = ["hammer", "swap", "points"];

function pick<T>(rng: RngState, items: readonly T[]): [T, RngState] {
  const [r, next] = nextRandom(rng);
  return [items[Math.floor(r * items.length)], next];
}

export function makeGoal(rng: RngState, level: number): [Goal, RngState] {
  const pool = POOLS[Math.min(Math.max(level, 1), 5)];
  let kind: GoalKind;
  let target: number;
  let reward: Reward;
  [[kind, target], rng] = pick(rng, pool);
  [reward, rng] = pick(rng, REWARDS);
  const window = WINDOW[Math.min(Math.max(level, 1), 5)];
  return [{ kind, target, progress: 0, movesLeft: window, window, reward, bonus: 100 * level }, rng];
}

/** Apply one move to a goal. Returns the updated goal and whether it is done, failed or still running. */
export function progressGoal(goal: Goal, f: MoveFacts): { goal: Goal; status: GoalStatus } {
  let progress = goal.progress;
  switch (goal.kind) {
    case "make":
      progress = Math.max(progress, ...f.steps.map((s) => s.to), 0) >= goal.target ? goal.target : 0;
      break;
    case "smash":
      progress += f.steps.reduce((n, s) => n + s.smashed.length, 0);
      break;
    case "chain":
      progress = Math.max(progress, f.steps.length);
      break;
    case "big":
      progress = Math.max(progress, ...f.steps.map((s) => s.group.length), 0);
      break;
    case "streak":
      progress = f.streak;
      break;
    case "score":
      progress += f.points;
      break;
    case "room":
      progress = f.empties;
      break;
  }
  const next = { ...goal, progress: Math.min(progress, goal.target), movesLeft: goal.movesLeft - 1 };
  if (progress >= goal.target) return { goal: next, status: "done" };
  if (next.movesLeft <= 0) return { goal: next, status: "failed" };
  return { goal: next, status: "active" };
}

export function goalText(g: Pick<Goal, "kind" | "target">): string {
  switch (g.kind) {
    case "make":
      return `Make a ${g.target}`;
    case "smash":
      return g.target === 1 ? "Smash a rock" : `Smash ${g.target} rocks`;
    case "chain":
      return `Chain ×${g.target}`;
    case "big":
      return `Merge ${g.target}+ at once`;
    case "streak":
      return `Merge ${g.target} in a row`;
    case "score":
      return `Score ${g.target}`;
    case "room":
      return `Free ${g.target} squares`;
  }
}

export function rewardText(g: Pick<Goal, "reward" | "bonus">): string {
  return g.reward === "hammer" ? "Hammer" : g.reward === "swap" ? "Swap" : `+${g.bonus} points`;
}
