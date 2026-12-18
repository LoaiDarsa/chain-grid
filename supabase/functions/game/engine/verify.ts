// Copied from src/engine/verify.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * Checking a run (Dec 17, for leaderboards). The game is deterministic: a run is its seed plus its list of swipes,
 * so the server replays the swipes with this same code and works out the score itself. A score typed in by hand can
 * never get onto a leaderboard; every swipe must be one the game allows, in order, until the run is over.
 * Shared by the game (to send runs) and the server's score function (to check them). Pure: no DOM, no clock.
 */
import { DIRS, newSwipeGame, PLAIN_RULES, swipe, type Dir, type SwipeState } from "./swipe.ts";
import { chainLength, DAILY_SWIPES, dailyLines, dailySeed, dailyStars } from "./swipe-daily.ts";

/** Swipes travel as one letter each: u d l r. */
const LETTER: Record<Dir, string> = { up: "u", down: "d", left: "l", right: "r" };
const FROM_LETTER: Record<string, Dir> = { u: "up", d: "down", l: "left", r: "right" };
export const encodeSwipes = (dirs: readonly Dir[]) => dirs.map((d) => LETTER[d]).join("");
export function decodeSwipes(text: string): Dir[] | null {
  const out: Dir[] = [];
  for (const ch of text) {
    const d = FROM_LETTER[ch];
    if (!d) return null;
    out.push(d);
  }
  return out;
}

/** Longest free game the server will replay (a careful bot's long game is ~1,200 swipes). */
export const MAX_FREE_SWIPES = 20000;

export interface CheckedRun {
  score: number;
  top: number;
  bestChain: number;
  swipes: number;
  stars: number | null;
}
export type Check = ({ ok: true } & CheckedRun) | { ok: false; reason: string };

/** Replays every swipe strictly: each one must move something, and none may come after the end. */
function strictReplay(start: SwipeState, dirs: readonly Dir[], limit: number): { state: SwipeState; bestChain: number } | string {
  let state = start;
  let bestChain = 1;
  for (let i = 0; i < dirs.length; i++) {
    if (state.over || state.moves >= limit) return `swipe ${i + 1} comes after the run ended`;
    const r = swipe(state, dirs[i]);
    if (!r) return `swipe ${i + 1} (${dirs[i]}) moves nothing`;
    bestChain = Math.max(bestChain, chainLength(r));
    state = r.state;
  }
  return { state, bestChain };
}

/** The calendar date of Daily number n (Daily #1 = 1 Dec 2026), as a local date. */
export const dateOfDaily = (n: number) => new Date(2026, 11, n);

/** A finished Daily: exactly DAILY_SWIPES swipes, or fewer if the board locked up. */
export function checkDaily(day: number, swipesText: string): Check {
  if (!Number.isInteger(day) || day < 1) return { ok: false, reason: "bad day" };
  const dirs = decodeSwipes(swipesText);
  if (!dirs) return { ok: false, reason: "bad swipes" };
  const date = dateOfDaily(day);
  const r = strictReplay(newSwipeGame(dailySeed(date), PLAIN_RULES), dirs, DAILY_SWIPES);
  if (typeof r === "string") return { ok: false, reason: r };
  if (!r.state.over && r.state.moves < DAILY_SWIPES) return { ok: false, reason: "the Daily is not finished" };
  const s = r.state;
  return { ok: true, score: s.score, top: s.top, bestChain: r.bestChain, swipes: s.moves, stars: dailyStars(s.score, dailyLines(date)) };
}

/** A finished free game: played until no swipe moves anything. */
export function checkFree(seed: number, swipesText: string): Check {
  if (!Number.isInteger(seed) || seed <= 0 || seed > 0xffffffff) return { ok: false, reason: "bad seed" };
  if (swipesText.length > MAX_FREE_SWIPES) return { ok: false, reason: "too many swipes" };
  const dirs = decodeSwipes(swipesText);
  if (!dirs) return { ok: false, reason: "bad swipes" };
  const r = strictReplay(newSwipeGame(seed), dirs, Infinity);
  if (typeof r === "string") return { ok: false, reason: r };
  if (!r.state.over) return { ok: false, reason: "the game is not over" };
  return { ok: true, score: r.state.score, top: r.state.top, bestChain: r.bestChain, swipes: r.state.moves, stars: null };
}

/** Daily numbers a player may still submit at a moment: local dates run from UTC−12 to UTC+14. */
export function openDailies(nowMs: number): number[] {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2026, 11, 1)) / 86_400_000) + 1;
  };
  return [...new Set([day(nowMs - 12 * 3_600_000), day(nowMs), day(nowMs + 14 * 3_600_000)])];
}

/** ISO week of a moment in UTC, e.g. "2026-W51". Weekly boards reset on Monday 00:00 UTC. */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow); // the Thursday of this week decides its year
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Nicknames: 3–16 letters (any alphabet), digits, spaces, _ or -; no words from a short blocklist. */
const BLOCK = ["admin", "moderator", "fuck", "shit", "bitch", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "porn", "sex", "dick", "pussy", "whore", "slut", "kys"];
export function cleanNickname(raw: string): string | null {
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 16) return null;
  if (!/^[\p{L}\p{N} _-]+$/u.test(name)) return null;
  const flat = name.toLowerCase().replace(/[\s_-]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s");
  if (BLOCK.some((w) => flat.includes(w))) return null;
  return name;
}

/** For tests and tools: every direction, so callers need not import swipe.ts. */
export const ALL_DIRS = DIRS;
