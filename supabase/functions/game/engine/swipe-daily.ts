// Copied from src/engine/swipe-daily.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * The Daily: one game a day, the same for everyone.
 *
 *  - Seeded by the local date, so everyone gets the same start and the same tiles in the same order. Nothing about the
 *    deal looks at the player.
 *  - Play until you're stuck (Dec 25). Extra tiles drop in on a fixed schedule (DAILY_RULES), so it gets harder at the
 *    same pace for everybody. There is no clock. The first version (40 swipes, highest score) was mostly luck: nobody
 *    could lose, so a skilled player beat an average one only 51% of the time; now it is 87% (scripts/balance/daily.c).
 *  - Three fixed star lines. Days are equally hard (the study found no lucky or unlucky days), so the lines never move.
 *  - One counted try per day, saved as its list of swipes, so leaving and coming back resumes it. A run left unfinished
 *    when the day ends counts with the score it had.
 * Pure: no DOM, no Math.random.
 */
import type { RngState } from "./rng.ts";
import { DAILY_RULES, newSwipeGame, swipe, type Dir, type SwipeResult, type SwipeState } from "./swipe.ts";

/** Bumped when the Daily's rules change, so a run saved under old rules is not replayed with new ones. */
export const DAILY_VERSION = 2;

/** Daily number, counting from launch day (Daily #1 = 1 Dec 2026). */
const LAUNCH_DAY = new Date(2026, 11, 1);
export function dailyNumber(date: Date): number {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - LAUNCH_DAY.getTime()) / 86_400_000) + 1;
}
/** The calendar date of Daily number n, as a local date. */
export const dateOfDaily = (n: number) => new Date(2026, 11, n);

/** The local calendar date as YYYYMMDD: the same seed for everyone that day. */
export function dailySeed(date: Date): RngState {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** First Daily number (a Monday) of the week that holds Daily number n. Weeks run Monday to Sunday. */
export function weekStart(n: number): number {
  const dow = dateOfDaily(n).getDay() || 7; // Monday = 1 ... Sunday = 7
  return n - (dow - 1);
}

/** Days in a row ending today (or yesterday, if today isn't played yet). */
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
/** The longest run of days in a row, ever. */
export function longestStreak(playedDays: number[]): number {
  const days = [...new Set(playedDays)].sort((a, b) => a - b);
  let best = 0, run = 0, prev = NaN;
  for (const d of days) {
    run = d === prev + 1 ? run + 1 : 1;
    prev = d;
    best = Math.max(best, run);
  }
  return best;
}

export const startDaily = (date: Date) => newSwipeGame(dailySeed(date), DAILY_RULES);

/** Rebuild a run from its saved swipes (the engine is deterministic). Stops at the first swipe that can't happen. */
export function replayDaily(date: Date, dirs: readonly Dir[]): { state: SwipeState; bestChain: number } {
  let state = startDaily(date);
  let bestChain = 1;
  for (const d of dirs) {
    const r = swipe(state, d);
    if (!r) break;
    bestChain = Math.max(bestChain, chainLength(r));
    state = r.state;
  }
  return { state, bestChain };
}

/** Longest chain in one swipe: 1 = a plain merge (or none), 2+ = chain links. */
export const chainLength = (r: SwipeResult) => (r.chains.length ? r.chains.length + 1 : 1);

/** Scores for 1, 2 and 3 stars. In the study a casual player gets one star on 3 days of 4, a regular one two stars on
 *  2 days of 5, and a skilled one all three on every second day. */
export const STAR_LINES = [10_000, 18_000, 28_000] as const;
export const dailyStars = (score: number): 0 | 1 | 2 | 3 => STAR_LINES.filter((l) => score >= l).length as 0 | 1 | 2 | 3;

// ---------- Share text (no spoilers: no board, no moves) ----------

export interface DailyResult {
  number: number;
  score: number;
  stars: number;
  top: number;
  bestChain: number;
}

export function shareDaily(r: DailyResult, opts: { url?: string; dayStreak?: number } = {}): string {
  const lines = [`Chain Grid Daily ${r.number}  ${"★".repeat(r.stars)}${"☆".repeat(3 - r.stars)}`];
  lines.push(`${r.score.toLocaleString("en-US")} points, biggest tile ${r.top}${r.bestChain > 1 ? `, chain of ${r.bestChain}` : ""}`);
  if (opts.dayStreak && opts.dayStreak > 1) lines.push(`${opts.dayStreak} days in a row`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}
