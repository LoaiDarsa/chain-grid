/**
 * The tiles: patterned cement floor tiles, drawn in code. Each number has its own pattern and its own colours, so two
 * neighbouring numbers never look alike even without reading them. Patterns sit in the corners and along the edges;
 * the middle stays plain for the number. After 12 the patterns start again with the colours swapped.
 * A tile set changes colours only (see TILE_SETS in engine/progress.ts for how each is earned).
 */

/** [ground, pattern, second pattern colour, number] */
type Ink = [string, string, string, string];

const SETS: Record<string, Ink[]> = {
  // Greens, blues, brick and mustard from old house floors.
  house: [
    ["#e9e6da", "#7fa894", "#2f5d50", "#1f2f3a"],
    ["#8fb8c4", "#e9e6da", "#25506b", "#16303f"],
    ["#d9a441", "#f4ecd2", "#8a4b1f", "#3a2110"],
    ["#4f7f6b", "#dfe7d3", "#1f4438", "#ffffff"],
    ["#b5473a", "#f0d9b8", "#6d1f1d", "#ffffff"],
    ["#2c5d85", "#c9dbe0", "#e0a93f", "#ffffff"],
    ["#efc9b4", "#b5473a", "#2f5d50", "#4a1d17"],
    ["#28343f", "#d9a441", "#e9e6da", "#ffffff"],
    ["#6f7d31", "#eee7c0", "#39451a", "#ffffff"],
    ["#7a3b55", "#efc9b4", "#d9a441", "#ffffff"],
    ["#c7d3d6", "#28343f", "#b5473a", "#1f2f3a"],
    ["#bf5a25", "#28343f", "#f4ecd2", "#ffffff"],
  ],
  // Flat, strongly different colours and almost no pattern: the easiest set to read, safe for colour-blind players.
  clear: [
    ["#ffffff", "#ffffff", "#c9ced4", "#14202b"],
    ["#a6cee8", "#a6cee8", "#6da8cc", "#14202b"],
    ["#f5d44c", "#f5d44c", "#cfaa14", "#14202b"],
    ["#0f7ac0", "#0f7ac0", "#0a5788", "#ffffff"],
    ["#e8862e", "#e8862e", "#b8620f", "#14202b"],
    ["#14202b", "#14202b", "#465665", "#ffffff"],
    ["#7fd0b5", "#7fd0b5", "#48a386", "#14202b"],
    ["#b3401f", "#b3401f", "#7e2a11", "#ffffff"],
    ["#d6c8ea", "#d6c8ea", "#a78fca", "#14202b"],
    ["#00694f", "#00694f", "#004735", "#ffffff"],
    ["#f0a9c0", "#f0a9c0", "#c97591", "#14202b"],
    ["#5b3b8c", "#5b3b8c", "#3c2463", "#ffffff"],
  ],
  harbour: [
    ["#eef3f3", "#7fa9bd", "#1f4b6e", "#173247"],
    ["#a9cbd6", "#f4f7f5", "#2b6388", "#123048"],
    ["#f0d58c", "#fbf5e0", "#2b6388", "#173247"],
    ["#3f86a8", "#e3eff1", "#12405e", "#ffffff"],
    ["#d8573f", "#fbe9dc", "#173247", "#ffffff"],
    ["#1d4d74", "#a9cbd6", "#f0d58c", "#ffffff"],
    ["#c5e0d3", "#2a7a71", "#1d4d74", "#103a3a"],
    ["#12283a", "#5fb0bd", "#eef3f3", "#ffffff"],
    ["#2a7a71", "#d8ece2", "#0f4540", "#ffffff"],
    ["#f3b49c", "#12283a", "#d8573f", "#3b1a14"],
    ["#5a7391", "#eef3f3", "#12283a", "#ffffff"],
    ["#e8a13c", "#12283a", "#fbf5e0", "#2b1a05"],
  ],
  orchard: [
    ["#f6f0dc", "#a7b852", "#4f6b24", "#2c3a14"],
    ["#c9d77e", "#f6f0dc", "#54752a", "#26340f"],
    ["#f2b84b", "#fff2cf", "#a6581a", "#472408"],
    ["#5c8a3a", "#e6efc6", "#2a4a19", "#ffffff"],
    ["#c9541f", "#ffe6cc", "#7d2710", "#ffffff"],
    ["#8f2f43", "#f5c9b8", "#f2b84b", "#ffffff"],
    ["#f7cdb8", "#c14a3c", "#5c8a3a", "#4c1712"],
    ["#2d3b22", "#c9d77e", "#f2b84b", "#ffffff"],
    ["#d6432f", "#ffe0b0", "#2d3b22", "#ffffff"],
    ["#b7d3b0", "#2f6b4a", "#8f2f43", "#17351f"],
    ["#6b4a2f", "#f2d6a2", "#c9d77e", "#ffffff"],
    ["#f0dd63", "#5c8a3a", "#d6432f", "#33360c"],
  ],
  neon: [
    ["#22253f", "#5ad1c8", "#f4f1ff", "#ffffff"],
    ["#1f3f5c", "#ffd166", "#5ad1c8", "#ffffff"],
    ["#4a2145", "#ff7eb6", "#ffd166", "#ffffff"],
    ["#5ad1c8", "#17323a", "#f4f1ff", "#0d2126"],
    ["#ff6b57", "#3a1220", "#ffd166", "#2c0a10"],
    ["#ffd166", "#4a2145", "#ff6b57", "#33142f"],
    ["#3557b7", "#bfe3ff", "#ff7eb6", "#ffffff"],
    ["#ff7eb6", "#3d1238", "#fff1c9", "#330d2e"],
    ["#14523f", "#9be564", "#ffd166", "#ffffff"],
    ["#9be564", "#17401f", "#22253f", "#122f12"],
    ["#6d3bbd", "#ffd166", "#5ad1c8", "#ffffff"],
    ["#f4f1ff", "#6d3bbd", "#ff6b57", "#241640"],
  ],
  ink: [
    ["#ffffff", "#1a1d22", "#9aa1a8", "#101316"],
    ["#c9ced2", "#ffffff", "#1a1d22", "#101316"],
    ["#1a1d22", "#ffffff", "#777e86", "#ffffff"],
    ["#ffffff", "#c22f2a", "#1a1d22", "#101316"],
    ["#777e86", "#ffffff", "#1a1d22", "#ffffff"],
    ["#c22f2a", "#ffffff", "#1a1d22", "#ffffff"],
    ["#e6e8ea", "#777e86", "#c22f2a", "#101316"],
    ["#1a1d22", "#c22f2a", "#ffffff", "#ffffff"],
    ["#a9b0b6", "#1a1d22", "#ffffff", "#101316"],
    ["#4a5158", "#e6e8ea", "#c22f2a", "#ffffff"],
    ["#ffffff", "#1a1d22", "#c22f2a", "#101316"],
    ["#8e1d19", "#e6e8ea", "#1a1d22", "#ffffff"],
  ],
  rose: [
    ["#fbeeee", "#d98f9c", "#8c3a50", "#4b1a2a"],
    ["#f0b8c0", "#fff6f4", "#a34660", "#4b1a2a"],
    ["#c5d8c4", "#fff6f4", "#55795a", "#22382a"],
    ["#c4566e", "#fde3e3", "#6e1f38", "#ffffff"],
    ["#f3d9a6", "#c4566e", "#55795a", "#4b2a12"],
    ["#6e1f38", "#f0b8c0", "#f3d9a6", "#ffffff"],
    ["#d9c8de", "#7a5688", "#fff6f4", "#35203f"],
    ["#55795a", "#e3eddc", "#f0b8c0", "#ffffff"],
    ["#e88a72", "#fff0e4", "#6e1f38", "#3f1110"],
    ["#7a5688", "#f0dff0", "#f3d9a6", "#ffffff"],
    ["#2f2030", "#e88a9c", "#f3d9a6", "#ffffff"],
    ["#fff6f4", "#6e1f38", "#55795a", "#4b1a2a"],
  ],
  gold: [
    ["#f3ecd9", "#c39a3b", "#6b5220", "#2a2110"],
    ["#1f4a43", "#d9b45a", "#f3ecd9", "#ffffff"],
    ["#c39a3b", "#2a2110", "#f3ecd9", "#1d1608"],
    ["#15263d", "#d9b45a", "#7f93ab", "#ffffff"],
    ["#7b1e26", "#e4c06a", "#f3ecd9", "#ffffff"],
    ["#e8dcc0", "#15263d", "#c39a3b", "#15263d"],
    ["#2f6a5e", "#f0d891", "#15263d", "#ffffff"],
    ["#241a2e", "#d9b45a", "#a34a5c", "#ffffff"],
    ["#e4c06a", "#7b1e26", "#15263d", "#3a0d10"],
    ["#3f5f8a", "#f0d891", "#15263d", "#ffffff"],
    ["#101312", "#e4c06a", "#e4c06a", "#f0d891"],
    ["#f0d891", "#1f4a43", "#7b1e26", "#132f2a"],
  ],
};

/** One corner's worth of pattern on a 100×100 tile; it is turned four times, like a real floor tile. */
const CORNERS: ((a: string, b: string) => string)[] = [
  // 1 quarter circle
  (a, b) => `<path d="M0 0H27A27 27 0 0 1 0 27Z" fill="${a}"/><path d="M0 0H12A12 12 0 0 1 0 12Z" fill="${b}"/>`,
  // 2 half rounds on the edges
  (a, b) => `<path d="M32 0A18 18 0 0 0 68 0Z" fill="${a}"/><path d="M41 0A9 9 0 0 0 59 0Z" fill="${b}"/><path d="M0 0H11L0 11Z" fill="${b}"/>`,
  // 3 stepped corner
  (a, b) => `<path d="M0 0H36V9H27V18H18V27H9V36H0Z" fill="${a}"/><path d="M0 0H18V9H9V18H0Z" fill="${b}"/>`,
  // 4 leaf pointing in
  (a, b) => `<path d="M0 0C22 0 32 12 32 32C12 32 0 22 0 0Z" fill="${a}"/><path d="M0 0L25 25" stroke="${b}" stroke-width="3.4"/><circle cx="50" cy="5" r="4.5" fill="${b}"/>`,
  // 5 triangles along the edge
  (a, b) => `<path d="M0 0H20L10 15ZM20 0H40L30 15ZM40 0H60L50 15ZM60 0H80L70 15ZM80 0H100L90 15Z" fill="${a}"/><path d="M0 0H13L0 13Z" fill="${b}"/>`,
  // 6 rings round the corner
  (a, b) => `<path d="M0 0H36A36 36 0 0 1 0 36Z" fill="${a}"/><path d="M0 0H27A27 27 0 0 1 0 27Z" fill="${b}"/><path d="M0 0H17A17 17 0 0 1 0 17Z" fill="${a}"/>`,
  // 7 diamonds
  (a, b) => `<path d="M50 -15L65 0L50 15L35 0Z" fill="${a}"/><path d="M0 0H25L0 25Z" fill="${b}"/><path d="M0 0H13L0 13Z" fill="${a}"/>`,
  // 8 star points
  (a, b) => `<path d="M0 0L42 9L25 25L9 42Z" fill="${a}"/><path d="M0 0H20L0 20Z" fill="${b}"/>`,
  // 9 scallops
  (a, b) => `<path d="M0 0A10 10 0 0 0 20 0A10 10 0 0 0 40 0A10 10 0 0 0 60 0A10 10 0 0 0 80 0A10 10 0 0 0 100 0Z" fill="${a}"/><path d="M0 0H22A22 22 0 0 1 0 22Z" fill="${b}"/>`,
  // 10 crossed bands
  (a, b) => `<path d="M0 26L26 0H38L0 38Z" fill="${a}"/><path d="M0 9L9 0H19L0 19Z" fill="${b}"/><path d="M43 0H57L50 12Z" fill="${a}"/>`,
  // 11 checks
  (a, b) => `<path d="M0 0H12V12H0ZM24 0H36V12H24ZM12 12H24V24H12ZM48 0H60V12H48ZM72 0H84V12H72Z" fill="${a}"/><path d="M12 0H24V12H12Z" fill="${b}"/>`,
  // 12 petals
  (a, b) => `<path d="M0 0C28 2 34 10 40 24C24 24 12 20 0 0Z" fill="${a}"/><path d="M0 0C2 28 10 34 24 40C24 24 20 12 0 0Z" fill="${a}"/><circle cx="0" cy="0" r="11" fill="${b}"/>`,
];

function ink(set: string, v: number): Ink {
  const s = SETS[set] ?? SETS.house;
  return s[(Math.max(1, v) - 1) % s.length];
}
/** The pattern's colours; the second time round (13 to 24, 37 to 48 ...) the two pattern colours trade places. */
function parts(set: string, v: number) {
  const [ground, a, b, num] = ink(set, v);
  const again = Math.floor((Math.max(1, v) - 1) / 12) % 2 === 1;
  return { ground, a: again ? b : a, b: again ? a : b, num, again };
}
const svgCache = new Map<string, string>();
/** A tile's pattern as an SVG picture. */
export function tileSvg(set: string, v: number): string {
  const key = `${set}/${v}`;
  let s = svgCache.get(key);
  if (!s) {
    const { ground, a, b, again } = parts(set, v);
    const shape = CORNERS[(Math.max(1, v) - 1) % CORNERS.length](a, b);
    const turned = set === "clear"
      ? `<path d="M0 88H100V100H0Z" fill="${b}"/>`
      : [0, 90, 180, 270].map((r) => `<g transform="rotate(${r} 50 50)">${shape}</g>`).join("");
    const ring = again ? `<rect x="19" y="19" width="62" height="62" rx="31" fill="${ground}" stroke="${a}" stroke-width="3"/>` : "";
    s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/>${turned}${ring}</svg>`;
    svgCache.set(key, s);
  }
  return s;
}
export const tileImage = (set: string, v: number) => `url("data:image/svg+xml,${encodeURIComponent(tileSvg(set, v))}")`;
export const tileInk = (set: string, v: number) => parts(set, v).num;
/** The tile's colours, for the chips that fly off it. */
export const tilePair = (set: string, v: number): string[] => {
  const p = parts(set, v);
  return [p.ground, p.a, p.b];
};
