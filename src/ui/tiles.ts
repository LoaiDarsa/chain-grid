/** Tile colours (tiles 1..10; bigger tiles stay white). Every neighbouring pair is easy to tell apart. */
export const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
export const tileColor = (v: number) => TILE_COLORS[Math.min(Math.max(v, 0), TILE_COLORS.length - 1)];
