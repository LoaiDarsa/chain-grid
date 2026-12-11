/**
 * Star chests: Journey stars fill a chest bar; every CHEST_STARS opens a chest.
 * Hard levels count their stars twice, Super Hard three times.
 * Rewards follow a fixed, published cycle (no random loot).
 */
export type LevelLabel = "normal" | "hard" | "superhard";
export const LABEL_WEIGHT: Record<LevelLabel, number> = { normal: 1, hard: 2, superhard: 3 };
export const CHEST_STARS = 30;

export type ThemeId = "candy" | "ocean" | "sunset" | "forest" | "neon" | "mono";
/** Tile colour themes, unlocked one per chest in this order ("candy" is the starting theme). */
export const THEMES: ThemeId[] = ["candy", "ocean", "sunset", "forest", "neon", "mono"];

export interface ChestReward {
  hints: number;
  /** Hearts to add (capped at the maximum). */
  hearts: number;
  theme: ThemeId | null;
}

/** Chest stars: each level's best stars, weighted by its label. */
export function chestStars(stars: readonly number[], labels: readonly LevelLabel[]): number {
  return stars.reduce((sum, s, i) => sum + (s || 0) * LABEL_WEIGHT[labels[i] ?? "normal"], 0);
}

/** What chest number n (1-based) holds. Odd chests: hints + a heart; every even chest also unlocks a theme. */
export function chestReward(n: number): ChestReward {
  const themeIndex = n / 2;
  const theme = n % 2 === 0 && themeIndex < THEMES.length ? THEMES[themeIndex] : null;
  return { hints: n % 2 === 1 ? 2 : 1, hearts: n % 2 === 1 ? 1 : 5, theme };
}

/** How many chests have been earned, and progress toward the next. */
export function chestProgress(weighted: number) {
  return { earned: Math.floor(weighted / CHEST_STARS), into: weighted % CHEST_STARS };
}
