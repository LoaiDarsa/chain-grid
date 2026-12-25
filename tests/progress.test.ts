import { describe, expect, it } from "vitest";
import { cleanProgress, emptyProgress, mergeProgress, openSets, playedDays, setProgress, TILE_SETS, type DayRecord, type Progress } from "../src/engine/progress";

const day = (o: Partial<DayRecord> = {}): DayRecord => ({ done: true, score: 100, stars: 1, top: 6, chain: 2, v: 2, ...o });
const make = (o: Partial<Progress> = {}): Progress => ({ ...emptyProgress(), ...o });

describe("progress", () => {
  it("survives any rubbish", () => {
    for (const x of [null, 5, "x", [], { best: 3, days: "no" }, { days: { a: {}, "-1": day(), "3": null } }, { best: { score: NaN, top: -5 } }]) expect(cleanProgress(x)).toEqual(emptyProgress());
    expect(cleanProgress({ days: { "3": { ...day(), s: "udlrz<script>" } } }).days["3"].s).toBeUndefined();
    expect(cleanProgress({ set: "nope" }).set).toBe("house");
  });

  it("joining two devices keeps the best of both, in any order", () => {
    const a = make({ best: { score: 500, top: 9, games: 4 }, days: { "1": day(), "2": day() } });
    const b = make({ best: { score: 900, top: 7, games: 2 }, days: { "3": day() } });
    const ab = mergeProgress(a, b);
    expect(ab.best).toEqual({ score: 900, top: 9, games: 4 });
    expect(playedDays(ab)).toEqual([1, 2, 3]);
    expect(mergeProgress(b, a)).toEqual(ab);
    expect(mergeProgress(ab, ab)).toEqual(ab);
  });

  it("for one day: finished beats unfinished, the account's finished try stands, the longer unfinished one goes on", () => {
    const m = (x: DayRecord, y: DayRecord) => mergeProgress(make({ days: { "9": x } }), make({ days: { "9": y } })).days["9"];
    expect(m(day({ done: false, s: "ud" }), day({ score: 7 })).score).toBe(7);
    expect(m(day({ score: 1 }), day({ score: 999 })).score).toBe(1);
    expect(m(day({ done: false, s: "ud" }), day({ done: false, s: "udlr" })).s).toBe("udlr");
  });

  it("old days keep their result but not their swipes", () => {
    const p = cleanProgress({ days: { "10": day({ s: "ud" }), "20": day({ s: "ud" }), "11": day({ done: false, s: "ud" }) } });
    expect(p.days["20"].s).toBe("ud");
    expect(p.days["10"].s).toBeUndefined();
    expect(p.days["10"].done).toBe(true);
  });
});

describe("tile sets", () => {
  it("open by playing: record tiles and days in a row", () => {
    expect(openSets(emptyProgress())).toEqual(["house", "clear"]);
    expect(openSets(make({ best: { score: 0, top: 9, games: 1 } }))).toContain("harbour");
    const threeDays = make({ days: { "4": day(), "5": day(), "6": day() } });
    expect(openSets(threeDays)).toContain("ink");
    // a streak that ended long ago still counts: a set is never taken away
    expect(openSets(make({ days: { ...threeDays.days, "40": day() } }))).toContain("ink");
  });
  it("say how far along you are", () => {
    const rose = TILE_SETS.find((t) => t.id === "rose")!;
    expect(setProgress(rose, make({ days: { "4": day(), "5": day() } }))).toEqual({ have: 2, need: 7, open: false });
  });
});
