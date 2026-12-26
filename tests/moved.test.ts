import { describe, expect, it } from "vitest";
import { cleanProgress } from "../src/engine/progress";
import { unpack } from "../src/moved";

const best = (score: number) => JSON.stringify(cleanProgress({ best: { score, top: 5, games: 1 } }));
const device = (saves: Record<string, string>) => (k: string) => saves[k] ?? null;

describe("saves that come along from the old address", () => {
  const sent = JSON.stringify({ "cg-progress": best(900), "cg-account": '{"name":"loai","kind":"guest"}', "cg-auth": "{}", "cg-swipe-free": '{"seed":1}' });

  it("an empty device gets everything", () => {
    expect(Object.keys(unpack(sent, device({}))).sort()).toEqual(["cg-account", "cg-auth", "cg-progress", "cg-swipe-free"]);
  });
  it("a device that was already used here keeps its own game and joins the records", () => {
    const out = unpack(sent, device({ "cg-progress": best(1200), "cg-swipe-free": '{"seed":2}' }));
    expect(JSON.parse(out["cg-progress"]).best.score).toBe(1200);
    expect(out["cg-swipe-free"]).toBeUndefined();
    expect(out["cg-account"]).toContain("loai");
  });
  it("an account on this device is never replaced, and nonsense does nothing", () => {
    expect(unpack(sent, device({ "cg-account": '{"name":"someone"}' }))).toEqual({});
    for (const bad of ["", "null", "[", "7", JSON.stringify({ other: "x", "cg-x": 7, "cg-<b>": "x" }), `"${"x".repeat(600_000)}"`]) expect(unpack(bad, device({}))).toEqual({});
  });
});
