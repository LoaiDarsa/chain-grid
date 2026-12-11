import { dailyNumber, type GameState } from "./game";
import { goalsText, type PuzzleGoal } from "./puzzle";

const TILE_EMOJI = ["🟩", "🟦", "🟪", "💗", "🟥", "🟧", "🟨", "🍏", "🌊", "⭐"];

/** Endless: the Wordle-style text a player pastes into a group chat. */
export function shareEndless(state: GameState, opts: { url?: string } = {}): string {
  const bar = TILE_EMOJI.slice(0, Math.min(state.topTile, TILE_EMOJI.length)).join("");
  const lines = ["Chain Grid Endless", `Score ${state.score} · top tile ${state.topTile} · best chain ×${state.longestChain}`, bar];
  const extras: string[] = [];
  if (state.rocksSmashed > 0) extras.push(`🪨 ${state.rocksSmashed} rocks smashed`);
  if (state.novasUsed > 0) extras.push(`💥 ${state.novasUsed} Supernova${state.novasUsed > 1 ? "s" : ""}`);
  if (extras.length) lines.push(extras.join(" · "));
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}

export interface DailyResult {
  goals: PuzzleGoal[];
  par: number;
  /** Moves in the winning line, or null if not solved. */
  moves: number | null;
  stars: number;
  attempts: number;
  usedHint: boolean;
}

/** Daily: no spoilers (no board, no moves), just how it went. */
export function shareDaily(r: DailyResult, date: Date, opts: { url?: string; dayStreak?: number } = {}): string {
  const lines = [`Chain Grid Daily #${dailyNumber(date)} ${r.moves === null ? "❌" : "⭐".repeat(r.stars) + "☆".repeat(3 - r.stars)}`];
  lines.push(`🎯 ${goalsText(r.goals)}`);
  if (r.moves !== null) {
    const tries = r.attempts <= 1 ? "first try" : `${r.attempts} tries`;
    lines.push(`Solved in ${r.moves} moves (par ${r.par}) · ${tries}${r.usedHint ? " · 💡" : ""}`);
  } else {
    lines.push(`Not solved today (par ${r.par})`);
  }
  if (opts.dayStreak && opts.dayStreak > 1) lines.push(`🔥 ${opts.dayStreak} days in a row`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}

/** Journey: share a level result. */
export function shareLevel(level: number, worldName: string, stars: number, moves: number, par: number, opts: { url?: string; totalStars?: number } = {}): string {
  const lines = [`Chain Grid Journey · Level ${level} ${"⭐".repeat(stars)}${"☆".repeat(3 - stars)}`, `${worldName} · ${moves} moves (par ${par})`];
  if (opts.totalStars) lines.push(`🗺️ ${opts.totalStars} stars so far`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}
