/**
 * The tiles: solid, rounded, one clear colour per number, each easy to tell from its neighbours and from an empty
 * square. After 12 the colours start again with an inner ring.
 * A tile set changes colours only (see TILE_SETS in engine/progress.ts for how each is earned).
 */
const DARK = "#1b2230", WHITE = "#ffffff";

/** Twelve tile colours per set; a leading "!" means white numbers, otherwise dark ones. */
const SETS: Record<string, string> = {
  house: "#ffcf4a #ff9a3d !#dc4a3a !#1c7fcf !#1d8a57 !#7350db !#d3447f !#0e8787 !#3350be #a6cc3c !#a03a36 !#2a3350",
  clear: "#cfd6df #a6cee8 #f5d44c !#0f72b4 #ef9440 !#1c2733 #7fd0b5 !#b3401f #d6c8ea !#00694f #f0a9c0 !#5b3b8c",
  harbour: "#bfe9ec #7fd0da #3fb0c6 !#1c7699 !#1f5f9e !#173b6c #f8d28e #f5a073 !#d04c38 !#9c3d54 #8ed1b8 !#0f7668",
  orchard: "#dbe56a #bfd43a #94c433 !#3b8428 #ffd445 #ffab30 #f77f35 !#d83a2a #ffb8a7 !#a6273f !#2b6b3f !#6b4423",
  neon: "!#343a66 #12c5d3 #ff74a4 #ffe14a !#7748f5 #2ee6a6 #ff8248 !#2c66ea !#c228c1 #b6f04a !#e02439 #98a2ff",
  ink: "#cfd5dc #aab3be #8791a0 !#626c78 !#434b56 !#1b2129 #f6b4ae !#d24136 !#a3251d #f9cfcb #8d98a5 !#5e0f0b",
  rose: "#f9cfdd #f39dbb #e7709a !#c4366a !#8c1f56 !#4f1442 #d9c7f0 #a78adb !#5d3fa3 #f9d9a8 #ec9068 !#2d1b4e",
  gold: "#ffdb80 #f3c048 #dca32a !#9c670a !#6f4705 !#2b2113 #cde3dc #66a896 !#1d5e50 #e7c2b8 !#a8442f !#16323f",
};
const list = new Map(Object.entries(SETS).map(([k, v]) => [k, v.split(" ").map((c) => ({ color: c.replace("!", ""), ink: c[0] === "!" ? WHITE : DARK }))]));

/** Mixes a colour towards black (amount < 0) or white (amount > 0). */
function shade(hex: string, amount: number): string {
  const to = amount < 0 ? 0 : 255, k = Math.abs(amount);
  return "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, "0")).join("");
}
export interface TileLook {
  color: string;
  /** The darker lower edge. */
  lip: string;
  ink: string;
  /** From 13 on: a ring in this colour. */
  ring: string;
}
export function tileLook(set: string, v: number): TileLook {
  const s = list.get(set) ?? list.get("house")!;
  const { color, ink } = s[(Math.max(1, v) - 1) % 12];
  const again = Math.floor((Math.max(1, v) - 1) / 12) % 2 === 1;
  return { color, lip: shade(color, -0.17), ink, ring: again ? (ink === WHITE ? shade(color, 0.45) : shade(color, -0.32)) : "transparent" };
}
/** The same as CSS, for tiles written as HTML. */
export const tileStyle = (set: string, v: number) => {
  const t = tileLook(set, v);
  return `--tile:${t.color};--lip:${t.lip};--ring:${t.ring};color:${t.ink}`;
};
/** The colours of the bits that fly off a merging tile. */
export const tileBits = (set: string, v: number): string[] => {
  const t = tileLook(set, v);
  return [t.color, shade(t.color, 0.4), t.lip];
};
