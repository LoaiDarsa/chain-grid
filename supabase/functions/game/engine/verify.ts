// Copied from src/engine/verify.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * Checking a run (for the leaderboards). The game is deterministic: a run is its seed plus its list of swipes, so the
 * server replays the swipes with this same code and works out the score itself. A score typed in by hand can never get
 * onto a leaderboard; every swipe must be one the game allows, in order.
 * Shared by the game (to send runs) and the server's function (to check them). Pure: no DOM, no clock.
 */
import { drop, dropSpot, newSwipeGame, swipe, type Dir, type SwipeState } from "./swipe.ts";
import { chainLength, dailyStars, dateOfDaily, startDaily } from "./swipe-daily.ts";

/** What happened in a run: swipes, and "x" for a tile that dropped on the beat (free game only). */
export type Action = Dir | "x";
/** Actions travel as one letter each: u d l r x. */
const LETTER: Record<Action, string> = { up: "u", down: "d", left: "l", right: "r", x: "x" };
const FROM_LETTER: Record<string, Action> = { u: "up", d: "down", l: "left", r: "right", x: "x" };
export const encodeSwipes = (actions: readonly Action[]) => actions.map((d) => LETTER[d]).join("");
export function decodeSwipes(text: string): Action[] | null {
  const out: Action[] = [];
  for (const ch of text) {
    const d = FROM_LETTER[ch];
    if (!d) return null;
    out.push(d);
  }
  return out;
}

/** Longest run the server will replay (the best bot's longest Daily is about 400 swipes, free game about 1,500). */
export const MAX_SWIPES = 5000;

export interface CheckedRun {
  score: number;
  top: number;
  bestChain: number;
  swipes: number;
  stars: number | null;
}
export type Check = ({ ok: true } & CheckedRun) | { ok: false; reason: string };

/** Replays every action strictly: each one must be possible, and none may come after the end. */
function strictReplay(start: SwipeState, text: string, drops: boolean): { state: SwipeState; bestChain: number } | string {
  if (text.length > MAX_SWIPES) return "too many swipes";
  const actions = decodeSwipes(text);
  if (!actions || (!drops && actions.includes("x"))) return "bad swipes";
  let state = start;
  let bestChain = 1;
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (state.over) return `swipe ${i + 1} comes after the run ended`;
    if (a === "x") {
      const d = drop(state);
      if (d) state = d.state;
      else if (!state.dropped && dropSpot(state) < 0) state = { ...state, over: true }; // no room for the tile: lost
      else return `drop ${i + 1} is not allowed`;
      continue;
    }
    const r = swipe(state, a);
    if (!r) return `swipe ${i + 1} (${a}) moves nothing`;
    bestChain = Math.max(bestChain, chainLength(r));
    state = r.state;
  }
  return { state, bestChain };
}
const checked = (r: { state: SwipeState; bestChain: number }, stars: number | null): Check => ({
  ok: true,
  score: r.state.score,
  top: r.state.top,
  bestChain: r.bestChain,
  swipes: r.state.moves,
  stars,
});

/** A Daily run. It may stop before the board is stuck: a run left unfinished when the day ends counts as it stands. */
export function checkDaily(day: number, swipesText: string): Check {
  if (!Number.isInteger(day) || day < 1) return { ok: false, reason: "bad day" };
  const r = strictReplay(startDaily(dateOfDaily(day)), swipesText, false);
  if (typeof r === "string") return { ok: false, reason: r };
  if (!r.state.moves) return { ok: false, reason: "nothing was played" };
  return checked(r, dailyStars(r.state.score));
}

/** A finished free game: played until no swipe moves anything, or until a dropped tile had no room. */
export function checkFree(seed: number, swipesText: string): Check {
  if (!Number.isInteger(seed) || seed <= 0 || seed > 0xffffffff) return { ok: false, reason: "bad seed" };
  const r = strictReplay(newSwipeGame(seed), swipesText, true);
  if (typeof r === "string") return { ok: false, reason: r };
  if (!r.state.over) return { ok: false, reason: "the game is not over" };
  return checked(r, null);
}

/** Daily numbers a player may still submit at a moment: local dates run from UTC−12 to UTC+14. A finished run may also
 *  wait up to a day for a connection. */
export function openDailies(nowMs: number): number[] {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2026, 11, 1)) / 86_400_000) + 1;
  };
  const out: number[] = [];
  for (let n = day(nowMs - 36 * 3_600_000); n <= day(nowMs + 14 * 3_600_000); n++) out.push(n);
  return out;
}
