import { describe, expect, it } from "vitest";
import { TILE_SETS } from "../src/engine/progress";
import { tileLook, tileStyle } from "../src/ui/tiles";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("tiles", () => {
  it("every number is easy to read on its tile, in every set", () => {
    const poor = TILE_SETS.flatMap((s) => Array.from({ length: 12 }, (_, i) => i + 1).map((v) => ({ tile: `${s.id} ${v}`, c: contrast(tileLook(s.id, v).ink, tileLook(s.id, v).color) }))).filter((x) => x.c < 3.9);
    expect(poor.map((x) => `${x.tile}: ${x.c.toFixed(2)}`)).toEqual([]);
  });
  it("no tile disappears into an empty square of the light board", () => {
    const pale = TILE_SETS.flatMap((s) => Array.from({ length: 12 }, (_, i) => i + 1).map((v) => ({ tile: `${s.id} ${v}`, c: contrast(tileLook(s.id, v).color, "#e8ecf3") }))).filter((x) => x.c < 1.08);
    expect(pale).toEqual([]);
  });
  it("numbers that can be on the board together never look the same", () => {
    for (const s of TILE_SETS) {
      const pics = Array.from({ length: 24 }, (_, i) => tileStyle(s.id, i + 1));
      for (let i = 0; i < 24; i++) for (let k = 1; k < 12 && i + k < 24; k++) expect(pics[i]).not.toBe(pics[i + k]);
    }
  });
});
