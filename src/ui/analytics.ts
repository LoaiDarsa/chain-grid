/**
 * One place for gameplay events. Today they go to the console in dev builds.
 * Later this forwards to a real analytics service (see ROADMAP.md) so we can
 * measure retention, session length and where players quit.
 */
export type GameEvent =
  | { name: "game_start"; mode: "free" | "daily" }
  | { name: "game_over"; mode: "free"; score: number; swipes: number; top: number; level: number }
  | { name: "daily_start"; day: number; resumed: boolean }
  | { name: "daily_done"; day: number; score: number; stars: number; top: number; bestChain: number }
  | { name: "share_clicked"; mode: "daily" | "free" };

export function track(event: GameEvent): void {
  if (import.meta.env.DEV) console.debug("[ChainGrid]", event);
}
