// Copied from src/engine/progress.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * A player's progress (records, Dailies, chosen tile set) and what it unlocks. Shared by the game and the server, so
 * progress from two devices is always joined the same way. Pure: no DOM, no clock.
 *
 * Rewards are earned by playing and only by playing: fixed goals, shown in advance, never random and never sold. They
 * change how the tiles look, never how the game plays.
 */
import { longestStreak } from "./swipe-daily.ts";

export interface DayRecord {
  /** The run's swipes as letters; kept for the last few days only (older days keep just the result). */
  s?: string;
  done: boolean;
  score: number;
  stars: number;
  top: number;
  chain: number;
  /** The Daily rules it was played under (DAILY_VERSION). */
  v: number;
}
export interface Progress {
  best: { score: number; top: number; games: number };
  days: Record<string, DayRecord>;
  /** The chosen tile set. */
  set: string;
}
export const emptyProgress = (): Progress => ({ best: { score: 0, top: 0, games: 0 }, days: {}, set: "house" });

const KEEP_SWIPES_DAYS = 4;
const num = (x: unknown, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(0, Math.floor(x))) : 0);

/** Turns anything (old saves, data from the network) into valid progress. Unknown or broken parts are left out. */
export function cleanProgress(raw: unknown): Progress {
  const out = emptyProgress();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as { best?: Record<string, unknown>; days?: Record<string, Record<string, unknown>>; set?: unknown };
  if (r.best && typeof r.best === "object") out.best = { score: num(r.best.score, 2e9), top: num(r.best.top, 999), games: num(r.best.games, 1e6) };
  if (typeof r.set === "string" && TILE_SETS.some((t) => t.id === r.set)) out.set = r.set;
  if (r.days && typeof r.days === "object") {
    const keys = Object.keys(r.days).filter((k) => /^[1-9]\d{0,4}$/.test(k)).map(Number).sort((a, b) => b - a).slice(0, 4000);
    const newest = keys[0] ?? 0;
    for (const k of keys) {
      const d = r.days[k];
      if (!d || typeof d !== "object") continue;
      const rec: DayRecord = { done: d.done === true, score: num(d.score, 2e9), stars: num(d.stars, 3), top: num(d.top, 999), chain: num(d.chain, 99), v: num(d.v, 99) };
      if (typeof d.s === "string" && /^[udlr]{0,5000}$/.test(d.s) && k > newest - KEEP_SWIPES_DAYS) rec.s = d.s;
      if (rec.done || rec.s) out.days[k] = rec;
    }
  }
  return out;
}

/** Joins two copies of a player's progress. Records: the higher one. Days: a finished Daily beats an unfinished one;
 *  if both are finished, `first` wins (the account's copy, because only the first try counts). */
export function mergeProgress(first: Progress, second: Progress): Progress {
  const days: Progress["days"] = { ...second.days };
  for (const [k, a] of Object.entries(first.days)) {
    const b = days[k];
    days[k] = !b || a.done || (!b.done && (a.s?.length ?? 0) >= (b.s?.length ?? 0)) ? a : b;
  }
  return cleanProgress({
    best: {
      score: Math.max(first.best.score, second.best.score),
      top: Math.max(first.best.top, second.best.top),
      games: Math.max(first.best.games, second.best.games),
    },
    days,
    set: first.set !== "house" ? first.set : second.set,
  });
}

export const playedDays = (p: Progress) => Object.entries(p.days).filter(([, d]) => d.done).map(([k]) => Number(k));

// ---------- tile sets ----------

export type Goal = { kind: "free" } | { kind: "tile"; n: number } | { kind: "streak"; n: number };
export interface TileSet {
  id: string;
  name: string;
  goal: Goal;
}
/** The balance lab puts a casual player's usual best tile at 10, a regular's at 13 and a skilled player's at 19. */
export const TILE_SETS: readonly TileSet[] = [
  { id: "house", name: "House", goal: { kind: "free" } },
  { id: "clear", name: "Plain", goal: { kind: "free" } },
  { id: "harbour", name: "Harbour", goal: { kind: "tile", n: 9 } },
  { id: "orchard", name: "Orchard", goal: { kind: "tile", n: 13 } },
  { id: "neon", name: "Night market", goal: { kind: "tile", n: 18 } },
  { id: "ink", name: "Ink", goal: { kind: "streak", n: 3 } },
  { id: "rose", name: "Rose water", goal: { kind: "streak", n: 7 } },
  { id: "gold", name: "Gold leaf", goal: { kind: "streak", n: 30 } },
];
export const tileSet = (id: string): TileSet => TILE_SETS.find((t) => t.id === id) ?? TILE_SETS[0];
/** How far along a set is: `have` out of `need` (streak goals count the longest streak ever, so a set is never lost). */
export function setProgress(t: TileSet, p: Progress): { have: number; need: number; open: boolean } {
  if (t.goal.kind === "free") return { have: 0, need: 0, open: true };
  const have = t.goal.kind === "tile" ? p.best.top : longestStreak(playedDays(p));
  return { have: Math.min(have, t.goal.n), need: t.goal.n, open: have >= t.goal.n };
}
export const openSets = (p: Progress): string[] => TILE_SETS.filter((t) => setProgress(t, p).open).map((t) => t.id);
