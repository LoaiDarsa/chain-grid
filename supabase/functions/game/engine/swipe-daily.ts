// Copied from src/engine/swipe-daily.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * Swipe Daily (Dec 17): one short challenge a day, the same for everyone.
 *
 *  - The game is seeded by the local date, so everyone gets the same start and the same tiles in the same order;
 *    the new tile enters by the usual fixed rule. Nothing about the deal looks at the player.
 *  - One goal: score as much as you can in DAILY_SWIPES swipes (about 2 minutes). Chains multiply points, so the
 *    twist is what separates a good score from a great one (sim: a casual player scores ~80% of a careful one).
 *  - Three star lines, shown before you play. They come from a fixed bot that plays the same day's game seeing only
 *    what a player sees (the board and the next tile). Mon–Tue gentle, Wed–Fri medium, weekend tough.
 *  - One counted try per day; the run is saved as its list of swipes, so leaving and coming back resumes it.
 * Pure: no DOM, no Math.random.
 */
import type { RngState } from "./rng.ts";
import { DIRS, newSwipeGame, PLAIN_RULES, swipe, type Dir, type SwipeResult, type SwipeState } from "./swipe.ts";

export const DAILY_SWIPES = 40;

/** Daily number, counting from launch day (Daily #1 = 1 Dec 2026). */
const LAUNCH_DAY = new Date(2026, 11, 1);
export function dailyNumber(date: Date): number {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - LAUNCH_DAY.getTime()) / 86_400_000) + 1;
}

/** The local calendar date as YYYYMMDD: the same seed for everyone that day. */
export function dailySeed(date: Date): RngState {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Monday and Tuesday are gentle, Wednesday to Friday medium, the weekend tough. */
export function tierFor(date: Date): 0 | 1 | 2 {
  const day = date.getDay(); // 0 = Sunday
  return day === 1 || day === 2 ? 0 : day === 0 || day === 6 ? 2 : 1;
}
export const TIER_NAMES = ["Gentle", "Medium", "Tough"] as const;

/** Consecutive-day streak ending today (or yesterday, if today isn't played yet). */
export function dayStreak(playedDays: number[], today: number): number {
  const set = new Set(playedDays);
  let day = set.has(today) ? today : today - 1;
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day--;
  }
  return streak;
}

/** The Daily always uses the plain rules (no levels, no waves): 40 calm swipes, the same for everyone. */
export const startDaily = (date: Date) => newSwipeGame(dailySeed(date), PLAIN_RULES);
export const dailyDone = (s: SwipeState) => s.over || s.moves >= DAILY_SWIPES;
export const swipesLeft = (s: SwipeState) => Math.max(0, DAILY_SWIPES - s.moves);

/** Rebuild a run from its saved swipes (the engine is deterministic). Stops at the first swipe that can't happen. */
export function replayDaily(date: Date, dirs: readonly Dir[]): { state: SwipeState; bestChain: number } {
  let state = startDaily(date);
  let bestChain = 1;
  for (const d of dirs) {
    if (dailyDone(state)) break;
    const r = swipe(state, d);
    if (!r) break;
    bestChain = Math.max(bestChain, chainLength(r));
    state = r.state;
  }
  return { state, bestChain };
}

/** Longest chain in one swipe: 1 = a plain merge (or none), 2+ = chain links. */
export const chainLength = (r: SwipeResult) => (r.chains.length ? r.chains.length + 1 : 1);

// ---------- Star lines: a fixed bot plays today's game ----------

const empties = (s: SwipeState) => s.cells.reduce((k, c) => k + (c ? 0 : 1), 0);

/** One bot move. It sees the board and the next tile only; for the tile after that it assumes a 1. */
export function botMove(s: SwipeState, style: "chain" | "tidy"): SwipeResult | null {
  const n = s.rules.size;
  const value = (t: SwipeState, pts: number) => {
    if (style === "chain") return pts + 8 * empties(t) + (t.over ? -1e5 : 0);
    const corner = [0, n - 1, n * (n - 1), n * n - 1].some((i) => t.cells[i]?.v === t.top) ? 1 : 0;
    return pts * 0.2 + 40 * t.top + 10 * empties(t) + 15 * corner + (t.over ? -1e5 : 0);
  };
  let best = -Infinity;
  let pick: SwipeResult | null = null;
  for (const d of DIRS) {
    const r = swipe(s, d);
    if (!r) continue;
    const peek = { ...r.state, next: 1 };
    let ahead = -Infinity;
    for (const d2 of DIRS) {
      const r2 = swipe(peek, d2);
      if (r2) ahead = Math.max(ahead, value(r2.state, r2.points));
    }
    const here = value(r.state, r.points);
    const v = ahead === -Infinity ? here : style === "chain" ? r.points + 0.7 * ahead + 8 * empties(r.state) : 0.4 * here + 0.6 * ahead;
    if (v > best) {
      best = v;
      pick = r;
    }
  }
  return pick;
}

export function botScore(seed: RngState, style: "chain" | "tidy"): number {
  let s = newSwipeGame(seed, PLAIN_RULES);
  while (!dailyDone(s)) {
    const r = botMove(s, style);
    if (!r) break;
    s = r.state;
  }
  return s.score;
}

/** The day's par: the better of two fixed bot styles on that day's game. */
export const dailyPar = (date: Date) => Math.max(botScore(dailySeed(date), "chain"), botScore(dailySeed(date), "tidy"));

/** How close to par the 3-star line sits, by tier (gentle, medium, tough). */
export const THREE_STAR = [0.85, 0.92, 1] as const;

/** Star lines for 1, 2 and 3 stars (rounded to 50 points). */
export function dailyLines(date: Date): [number, number, number] {
  const three = dailyPar(date) * THREE_STAR[tierFor(date)];
  const r = (x: number) => Math.max(50, Math.round(x / 50) * 50);
  return [r(three * 0.5), r(three * 0.75), r(three)];
}

export function dailyStars(score: number, lines: readonly number[]): 0 | 1 | 2 | 3 {
  return (lines.filter((l) => score >= l).length as 0 | 1 | 2 | 3);
}

// ---------- Share text (no spoilers: no board, no moves) ----------

export interface SwipeDailyResult {
  number: number;
  score: number;
  stars: number;
  top: number;
  bestChain: number;
}

export function shareSwipeDaily(r: SwipeDailyResult, opts: { url?: string; dayStreak?: number } = {}): string {
  const lines = [`Chain Grid Daily #${r.number} ${"⭐".repeat(r.stars)}${"☆".repeat(3 - r.stars)}`];
  lines.push(`${r.score.toLocaleString("en-US")} points in ${DAILY_SWIPES} swipes`);
  lines.push(`Biggest tile ${r.top}${r.bestChain > 1 ? ` · best chain ×${r.bestChain}` : ""}`);
  if (opts.dayStreak && opts.dayStreak > 1) lines.push(`🔥 ${opts.dayStreak} days in a row`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}
