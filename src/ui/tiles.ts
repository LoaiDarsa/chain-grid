/** Tile colours. 1..10 are flat colours where every neighbouring pair is easy to tell apart. Since levels (Dec 18)
 * tiles above 10 are common, so 11+ get bright two-colour gradients (still dark text), cycling after 16. */
export const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
const BIG = [
  "linear-gradient(135deg, #ffd84d, #ff7f6e)", // 11 sunset
  "linear-gradient(135deg, #6cc6ff, #b79cff)", // 12 sky
  "linear-gradient(135deg, #7be0b5, #ffd84d)", // 13 lime
  "linear-gradient(135deg, #ff9bd0, #b79cff)", // 14 candy
  "linear-gradient(135deg, #ffab52, #ff4f8b)", // 15 fire
  "linear-gradient(135deg, #56d6c9, #6cc6ff)", // 16 sea
];
export const tileColor = (v: number) => (v <= 10 ? TILE_COLORS[Math.max(v, 0)] : BIG[(v - 11) % BIG.length]);
/** A plain colour for a tile (for particles on the canvas, which can't draw a CSS gradient). */
export const tileSolid = (v: number) => (v <= 10 ? TILE_COLORS[Math.max(v, 0)] : BIG[(v - 11) % BIG.length].match(/#[0-9a-f]{6}/i)![0]);
