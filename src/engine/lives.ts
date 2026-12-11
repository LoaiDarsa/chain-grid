/**
 * Hearts (lives) for Journey levels.
 * - Up to MAX_LIVES hearts. Failing a level, or restarting / leaving it after
 *   placing a tile, costs one. Winning costs nothing.
 * - One heart refills every REFILL_MS while below the maximum.
 * - Hearts are never sold. Extra hearts come only from opt-in ads and chests.
 * Pure: the current time is passed in, so the rules are exact and testable.
 */
export const MAX_LIVES = 5;
export const REFILL_MS = 20 * 60 * 1000;

export interface Lives {
  count: number;
  /** When the heart currently refilling started refilling (ms). Only meaningful below the max. */
  since: number;
}

export const fullLives = (now: number): Lives => ({ count: MAX_LIVES, since: now });

/** Apply refills up to `now`. */
export function settle(l: Lives, now: number): Lives {
  if (l.count >= MAX_LIVES) return { count: l.count, since: now };
  const gained = Math.max(0, Math.floor((now - l.since) / REFILL_MS));
  const count = Math.min(MAX_LIVES, l.count + gained);
  return { count, since: count >= MAX_LIVES ? now : l.since + gained * REFILL_MS };
}

/** Milliseconds until the next heart, or 0 when full. */
export function nextHeartIn(l: Lives, now: number): number {
  const s = settle(l, now);
  return s.count >= MAX_LIVES ? 0 : s.since + REFILL_MS - now;
}

/** Spend one heart; null if there are none. */
export function spendLife(l: Lives, now: number): Lives | null {
  const s = settle(l, now);
  if (s.count <= 0) return null;
  // Dropping below the max starts the refill clock now.
  return { count: s.count - 1, since: s.count >= MAX_LIVES ? now : s.since };
}

/** Gain hearts (ad or chest), never above the max. */
export function gainLives(l: Lives, now: number, n = 1): Lives {
  const s = settle(l, now);
  const count = Math.min(MAX_LIVES, s.count + n);
  return { count, since: count >= MAX_LIVES ? now : s.since };
}
