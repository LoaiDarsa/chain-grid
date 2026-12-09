/**
 * One place for gameplay events. Today they go to the console in dev builds.
 * Later this forwards to a real analytics service (see ROADMAP.md) so we can
 * measure retention, session length and where players quit.
 */
export type GameEvent =
  | { name: "game_start"; mode: string }
  | { name: "move"; chain: number; moves: number; streak: number }
  | { name: "level_up"; level: number; moves: number }
  | { name: "tile_unlocked"; tile: number }
  | { name: "game_over"; mode: string; score: number; moves: number; topTile: number; level: number; rocksSmashed: number }
  | { name: "undo_ad_completed" }
  | { name: "share_clicked"; mode: string }
  | { name: "tutorial_done" }
  | { name: "board_grew"; size: number; moves: number }
  | { name: "perk_chosen"; perk: string; offered: string[] }
  | { name: "goal_done"; kind: string; reward: string }
  | { name: "goal_failed"; kind: string }
  | { name: "booster_used"; booster: "hammer" | "bomb" | "swap"; rescue: boolean }
  | { name: "trophy"; id: string };

export function track(event: GameEvent): void {
  if (import.meta.env.DEV) console.debug("[ChainGrid]", event);
}
