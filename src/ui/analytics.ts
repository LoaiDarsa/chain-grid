/**
 * One place for gameplay events. Today they go to the console in dev builds.
 * Later this forwards to a real analytics service (see ROADMAP.md) so we can
 * measure retention, session length and where players quit.
 */
export type GameEvent =
  | { name: "game_start"; mode: string }
  | { name: "move"; chain: number; moves: number; streak: number }
  | { name: "phase"; wave: number; phase: string; moves: number }
  | { name: "tile_unlocked"; tile: number }
  | { name: "game_over"; mode: string; score: number; moves: number; topTile: number; wave: number; rocksSmashed: number }
  | { name: "undo_ad_completed" }
  | { name: "hint_ad_completed" }
  | { name: "share_clicked"; mode: string }
  | { name: "tutorial_done" }
  | { name: "board_grew"; size: number; moves: number }
  | { name: "perk_chosen"; perk: string; offered: string[] }
  | { name: "tool_ready"; tool: string; moves: number }
  | { name: "tool_used"; tool: "hammer" | "bomb" | "swap"; rescue: boolean }
  | { name: "supernova"; points: number; moves: number; free: boolean }
  | { name: "puzzle_start"; day: number; attempt: number }
  | { name: "puzzle_solved"; day: number; moves: number; par: number; attempts: number; hint: boolean }
  | { name: "puzzle_failed"; day: number; attempt: number }
  | { name: "fever"; moves: number }
  | { name: "level_start"; level: number; attempt: number }
  | { name: "level_failed"; level: number; attempt: number }
  | { name: "level_complete"; level: number; stars: number; moves: number; par: number; attempts: number; hint: boolean }
  | { name: "world_complete"; world: number }
  | { name: "chest_opened"; chest: number }
  | { name: "heart_ad_completed" };

export function track(event: GameEvent): void {
  if (import.meta.env.DEV) console.debug("[ChainGrid]", event);
}
