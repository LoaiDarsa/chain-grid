/**
 * One place for gameplay events. Today they go to the console in dev builds.
 * Later this forwards to a real analytics service (see ROADMAP.md) so we can
 * measure retention, session length and where players quit.
 */
export type GameEvent =
  | { name: "game_start"; mode: string }
  | { name: "move"; chain: number; moves: number }
  | { name: "game_over"; mode: string; score: number; moves: number; topTile: number }
  | { name: "undo_ad_completed" }
  | { name: "share_clicked"; mode: string };

export function track(event: GameEvent): void {
  if (import.meta.env.DEV) console.debug("[ChainGrid]", event);
}
