import { dailyNumber, type GameState } from "./game";

const TILE_EMOJI = ["🟩", "🟦", "🟪", "💗", "🟥", "🟧", "🟨", "🍏", "🌊", "⭐"];

/** The Wordle-style text a player pastes into a group chat. No spoilers. */
export function shareText(state: GameState, date: Date, url?: string): string {
  const title = state.mode === "daily" ? `Chain Grid Daily #${dailyNumber(date)}` : "Chain Grid Endless";
  const bar = TILE_EMOJI.slice(0, Math.min(state.topTile, TILE_EMOJI.length)).join("");
  const lines = [
    title,
    `Score ${state.score} · top tile ${state.topTile} · best chain ×${state.longestChain}`,
    bar,
  ];
  if (url) lines.push(url);
  return lines.join("\n");
}
