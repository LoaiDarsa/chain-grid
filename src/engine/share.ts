import { dailyNumber, type GameState } from "./game";

const TILE_EMOJI = ["🟩", "🟦", "🟪", "💗", "🟥", "🟧", "🟨", "🍏", "🌊", "⭐"];

/** The Wordle-style text a player pastes into a group chat. No spoilers. */
export function shareText(state: GameState, date: Date, opts: { url?: string; dayStreak?: number } = {}): string {
  const title = state.mode === "daily" ? `Chain Grid Daily #${dailyNumber(date)}` : "Chain Grid Endless";
  const bar = TILE_EMOJI.slice(0, Math.min(state.topTile, TILE_EMOJI.length)).join("");
  const lines = [
    title,
    `Score ${state.score} · top tile ${state.topTile} · best chain ×${state.longestChain}`,
    bar,
  ];
  const extras: string[] = [];
  if (state.rocksSmashed > 0) extras.push(`🪨 ${state.rocksSmashed} rocks smashed`);
  if (state.goalsDone > 0) extras.push(`🎯 ${state.goalsDone} goals`);
  if (extras.length) lines.push(extras.join(" · "));
  if (state.mode === "daily" && opts.dayStreak && opts.dayStreak > 1) lines.push(`🔥 ${opts.dayStreak} days in a row`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n");
}
