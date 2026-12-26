import { describe, expect, it } from "vitest";
import { bagAt, beatAt, canSwipe, DIRS, drop, dropSpot, extraAt, floorAt, giftWorks, levelAt, levelTiles, needsGift, newSwipeGame, phaseAt, PLAIN_RULES, swipe, swipePoints, SWIPE_RULES, tileAfterNext, useGift, type SwipeState, type Tile } from "../src/engine/swipe";

/** A state with a given 4×4 picture: digits are tiles, "." empty. Next tile 1, an empty deck refilled from the bag. */
function stateOf(rows: string[], next = 1, chains = true): SwipeState {
  let id = 1;
  const cells: (Tile | null)[] = rows.join("").split("").map((ch) => (ch === "." ? null : { id: id++, v: Number(ch) }));
  return { rules: { ...SWIPE_RULES, chains }, cells, rng: 7, deck: [], next, nextId: 100, score: 0, moves: 0, top: 0, over: false };
}
const picture = (s: SwipeState) => {
  const n = s.rules.size;
  return Array.from({ length: n }, (_, r) => s.cells.slice(r * n, r * n + n).map((c) => (c ? String(c.v) : ".")).join(""));
};

describe("swipe & chain", () => {
  it("tiles slide as far as they can; two equal tiles merge into the next number, once per swipe", () => {
    const r = swipe(stateOf(["11..", "2.2.", "1111", "...."], 1, false), "left")!;
    // row 0: 1+1 → 2; row 1: 2 . 2 → 3; row 2: 1111 → 2 2 (each tile merges once); the new tile enters on the right
    expect(picture(r.state).slice(0, 3).map((row) => row.slice(0, 3))).toEqual(["2..", "3..", "22."]);
    expect([3, 7, 11, 15]).toContain(r.spawn.at); // the right edge
    expect(r.merges.map((m) => m.v)).toEqual([2, 3, 2, 2]);
  });

  it("a swipe that moves nothing is not a move", () => {
    const s = stateOf(["1...", "2...", "1...", "2..."]);
    expect(canSwipe(s, "left")).toBe(false);
    expect(swipe(s, "left")).toBeNull();
    expect(canSwipe(s, "right")).toBe(true);
  });

  it("chains: a tile that just merged takes in equal neighbours, and can keep going", () => {
    // 1+1 merge into a 2 at the left of row 0; it touches the 2 below it → 3; that 3 touches the 3 beside it → 4
    const s = stateOf(["113.", "2...", "....", "...."]);
    const r = swipe(s, "left")!;
    expect(r.merges).toHaveLength(1);
    expect(r.chains.map((w) => w.map((c) => [c.v, c.link]))).toEqual([[[3, 2]], [[4, 3]]]);
    expect(picture(r.state)[0][0]).toBe("4");
    expect(r.points).toBe(swipePoints(2, 1) + swipePoints(3, 2) + swipePoints(4, 3));
    // with chains off the same swipe stops at the 2
    expect(picture(swipe(stateOf(["113.", "2...", "....", "...."], 1, false), "left")!.state)[0][0]).toBe("2");
  });

  it("the new tile enters on the edge you swiped away from, nearest its middle, and the next tile is shown", () => {
    const r = swipe(stateOf(["1...", "....", "....", "...1"], 3), "down")!;
    // swiped down → enters on the top edge; middle squares of a 4-wide edge are columns 1 and 2 → column 1 first
    expect(r.spawn).toEqual({ id: 100, at: 1, v: 3 });
    expect(r.state.cells[1]).toEqual({ id: 100, v: 3 });
    expect([1, 2, 3]).toContain(r.state.next);
  });

  it("fair dealer: the deck is a shuffled bag (every 12 tiles: six 1s, four 2s, two 3s), the same for a seed", () => {
    let s = newSwipeGame(42);
    const dealt: number[] = [];
    // deal 24 tiles by playing any legal swipe
    while (dealt.length < 24 && !s.over) {
      dealt.push(s.next);
      const d = DIRS.find((x) => canSwipe(s, x))!;
      s = swipe(s, d)!.state;
    }
    // bag boundaries depend on the start tiles (3 dealt first): check counts over the 24 after them
    const counts = [1, 2, 3].map((v) => dealt.filter((x) => x === v).length);
    expect(counts.reduce((a, b) => a + b)).toBe(24);
    expect(newSwipeGame(42).cells).toEqual(newSwipeGame(42).cells);
    expect(newSwipeGame(42).cells.filter(Boolean)).toHaveLength(SWIPE_RULES.start); // three different start squares
    expect(newSwipeGame(42).next).toBe(newSwipeGame(42).next);
  });

  it("game over when no swipe moves anything", () => {
    const s = stateOf(["1212", "2121", "1212", "2121"]);
    expect(DIRS.some((d) => canSwipe(s, d))).toBe(false);
    const almost = stateOf(["1212", "2121", "1212", "212."], 1);
    const r = swipe(almost, "right")!;
    expect(r.state.over).toBe(DIRS.every((d) => !canSwipe(r.state, d)));
  });
});

describe("fair dealer (no rigging)", () => {
  /** The tiles dealt, in order, while playing with a given style. Stops at the first extra tile that had no room (a full
   *  board gets none), because from there on players have taken a different number of tiles from the bag. */
  function dealt(seed: number, pick: (s: SwipeState, k: number) => (typeof DIRS)[number] | undefined, swipes = 120, rules = SWIPE_RULES) {
    let s = newSwipeGame(seed, rules);
    const out = [s.next];
    for (let k = 0; k < swipes && !s.over; k++) {
      const d = pick(s, k);
      if (!d) break;
      const r = swipe(s, d)!;
      if (extraAt(rules, r.state.moves) && !r.extra) {
        expect(r.state.over || dropSpot(r.state) < 0).toBe(true); // the only reason an extra tile may stay away
        break;
      }
      if (r.extra) out.push(r.extra.v);
      out.push(r.state.next);
      s = r.state;
    }
    return { out, score: s.score, cells: s.cells.map((c) => c?.v ?? 0).join("") };
  }
  const first = (s: SwipeState) => DIRS.find((d) => canSwipe(s, d));
  const rotate = (s: SwipeState, k: number) => DIRS.map((_, i) => DIRS[(i + k) % 4]).find((d) => canSwipe(s, d));
  const greedy = (s: SwipeState) => {
    let best = -1, pick: (typeof DIRS)[number] | undefined;
    for (const d of DIRS) {
      const r = swipe(s, d);
      if (r && r.points > best) [best, pick] = [r.points, d];
    }
    return pick;
  };

  it("the tiles you get depend only on the seed, never on the board, the score or how you play", () => {
    for (const seed of [1, 42, 20261217]) {
      const a = dealt(seed, first), b = dealt(seed, rotate), c = dealt(seed, greedy);
      // the games really did differ...
      expect(new Set([a.cells, b.cells, c.cells]).size).toBeGreaterThan(1);
      // ...yet every player was dealt the same tiles in the same order, for as long as each game lasted
      const len = Math.min(a.out.length, b.out.length, c.out.length);
      expect(b.out.slice(0, len)).toEqual(a.out.slice(0, len));
      expect(c.out.slice(0, len)).toEqual(a.out.slice(0, len));
    }
  });

  it("every bag holds exactly the published tiles (six 1s, four 2s, two 3s, in both games)", () => {
    expect(SWIPE_RULES.bag).toEqual(PLAIN_RULES.bag);
    expect(bagAt(SWIPE_RULES, 0)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
    const { out } = dealt(7, rotate, 400, PLAIN_RULES);
    const bags = Math.floor((out.length + 3) / 12) - 1; // the 3 start tiles come from the first bag
    for (let b = 1; b <= bags; b++) {
      const bag = out.slice(b * 12 - 3, b * 12 + 9);
      if (bag.length < 12) break;
      expect([1, 2, 3].map((v) => bag.filter((x) => x === v).length)).toEqual(PLAIN_RULES.bag);
    }
  });

  it("the seeded random numbers repeat exactly for the same seed", () => {
    expect(newSwipeGame(99)).toEqual(newSwipeGame(99));
    expect(newSwipeGame(99)).not.toEqual(newSwipeGame(100));
  });
});

describe("levels (Dec 18)", () => {
  const rotate = (s: SwipeState, k: number) => DIRS.map((_, i) => DIRS[(i + k) % 4]).find((d) => canSwipe(s, d));
  /** The first breather swipe of wave w (0-based): there the level goes up. */
  const up = (w: number) => {
    let k = 1;
    while (levelAt(SWIPE_RULES, k) <= w) k++;
    return k;
  };

  describe("rocks (Loai, Dec 26): the number is the hits left", () => {
    // level 5 is in force: new tiles are 5, 6, 7; anything smaller is rock
    const at5 = (cells: number[], extra: Partial<SwipeState> = {}): SwipeState => ({
      ...newSwipeGame(1), moves: up(3) + 6, next: 5, nextId: 99, score: 0, cells: cells.map((v, i) => (v ? { id: i + 1, v } : null)), ...extra,
    });
    const values = (s: SwipeState) => s.cells.map((c) => c?.v ?? 0);

    it("a plain merge right beside a rock is one hit: 3 becomes 2, and 1 breaks", () => {
      expect(floorAt(SWIPE_RULES, at5([]).moves)).toBe(5);
      const r = swipe(at5([5, 5, 3, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "left")!;
      // the two 5s become a 6 at the left; the 3 slid in beside it, the 1 is below it
      expect(r.rockHits).toEqual([{ id: 5, at: 4, left: 0, link: 1 }, { id: 3, at: 1, left: 2, link: 1 }]);
      expect(values(r.state).slice(0, 2)).toEqual([6, 2]);
      expect(values(r.state)[4]).toBe(0);
    });

    it("every merge of a chain is another hit", () => {
      const r = swipe(at5([5, 5, 3, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "left")!;
      expect(r.chains.flat()).toHaveLength(1); // 5+5 = 6, and that 6 takes in the 6 below: chain of 2
      expect(r.rockHits.map((h) => [h.left, h.link])).toEqual([[2, 1], [1, 2]]);
      expect(values(r.state).slice(0, 2)).toEqual([7, 1]);
      const longer = swipe(at5([5, 5, 2, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "left")!;
      expect(longer.rockHits.map((h) => h.left)).toEqual([1, 0]); // a 2 breaks at once
      expect(values(longer.state)[1]).toBe(0);
    });

    it("diagonal doesn't count, and neither does a merge further away", () => {
      const r = swipe(at5([5, 5, 0, 0, 7, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "left")!;
      expect(r.merges).toHaveLength(1);
      expect(r.rockHits).toEqual([]);
    });

    it("rocks slide but never merge, not even with an equal rock, and a board of rocks alone is stuck", () => {
      const r = swipe(at5([0, 2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "left")!;
      expect(r.merges).toEqual([]);
      expect(values(r.state).slice(0, 2)).toEqual([2, 2]);
      const full = at5([1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3, 1, 1, 2, 2]);
      for (const d of DIRS) expect(canSwipe(full, d)).toBe(false);
    });

    it("a leftover needs as many hits as its number, but never more than 3", () => {
      // the swipe that brings level 8: leftovers of 7 become rocks
      const s = at5([7, 0, 0, 9, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0], { moves: up(6) - 1, next: 8 });
      const r = swipe(s, "right")!;
      expect(r.levelUp).toBe(7);
      expect(values(r.state).filter((v) => v && v < 8).sort()).toEqual([2, 3]);
    });

    it("in real games: only merges right beside a rock hit it, one hit each", () => {
      const near = (a: number, b: number) => Math.abs(a - b) === 4 || (Math.abs(a - b) === 1 && Math.floor(a / 4) === Math.floor(b / 4));
      let hits = 0, broken = 0;
      for (let seed = 1; seed <= 60; seed++) {
        let s = newSwipeGame(seed);
        for (let k = 0; !s.over && !needsGift(s) && k < 300; k++) {
          const r = swipe(s, DIRS.map((_, i) => DIRS[(i + k) % 4]).find((d) => canSwipe(s, d))!)!;
          const floor = floorAt(SWIPE_RULES, s.moves);
          for (const m of r.merges) expect(m.v).toBeGreaterThan(floor);
          const spots = [...r.merges.map((m) => ({ at: m.at, link: 1 })), ...r.chains.flat()];
          for (const h of r.rockHits) {
            expect(h.left).toBeLessThan(3);
            expect(spots.some((m) => m.link === h.link && near(m.at, h.at))).toBe(true);
            hits++;
            if (!h.left) broken++;
          }
          s = r.state;
        }
      }
      expect(hits).toBeGreaterThan(50);
      expect(broken).toBeGreaterThan(20);
    });
  });

  it("the level goes up at each breather; new tiles step up; leftovers turn to rock", () => {
    let levelUps = 0;
    for (const seed of [3, 11, 29, 47, 101, 202, 303]) {
      let s = newSwipeGame(seed);
      for (let k = 0; !s.over && k < 400; k++) {
        const d = rotate(s, k);
        if (!d) break;
        const r = swipe(s, d)!;
        const step = levelAt(SWIPE_RULES, r.state.moves);
        if (r.spawn.at >= 0) expect(r.spawn.v).toBeGreaterThanOrEqual(1 + step);
        expect(r.state.next).toBeGreaterThanOrEqual(floorAt(SWIPE_RULES, r.state.moves + 1));
        const up = step > levelAt(SWIPE_RULES, r.state.moves - 1);
        expect(r.levelUp).toBe(up ? step : null);
        if (up) {
          expect(phaseAt(SWIPE_RULES, r.state.moves).phase).toBe("breather");
          levelUps++;
        }
        s = r.state;
      }
    }
    expect(levelUps).toBeGreaterThan(0);
  });

  it("levels never stop (no ceiling, Dec 20), and depend on the swipe count alone", () => {
    expect([0, 1, 2].map(up)).toEqual([39, 87, 140]); // the waves get 48, then 53 swipes long
    expect(up(60)).toBeGreaterThan(up(59));
    expect(levelTiles(SWIPE_RULES, 0)).toEqual([1, 2, 3]);
    expect(levelTiles(SWIPE_RULES, 10)).toEqual([11, 12, 13]);
    expect(floorAt(SWIPE_RULES, 0)).toBe(1);
    expect(floorAt(SWIPE_RULES, 39)).toBe(2);
    expect(floorAt(SWIPE_RULES, up(9))).toBe(11);
  });
});

describe("waves: calm, build-up, rush, breather (Dec 18)", () => {
  it("phases follow the swipe count: 14 calm, 8 build-up, 16 rush, 5 breather, then again, longer", () => {
    const ph = (k: number) => phaseAt(SWIPE_RULES, k).phase;
    expect([1, 14, 15, 22, 23, 38, 39, 43, 44].map(ph)).toEqual(["calm", "calm", "build", "build", "rush", "rush", "breather", "breather", "calm"]);
    expect(phaseAt(SWIPE_RULES, 44).wave).toBe(1);
    expect(phaseAt(SWIPE_RULES, 23).left).toBe(16);
    // each wave: 3 more calm and 2 more rush swipes, until the fifth
    const lengths: Record<string, number>[] = [];
    for (let k = 1; k <= 500; k++) {
      const { phase, wave, at, left } = phaseAt(SWIPE_RULES, k);
      (lengths[wave] ??= {})[phase] = at + left;
    }
    expect(lengths.slice(0, 7).map((l) => l.calm)).toEqual([14, 17, 20, 23, 26, 26, 26]);
    expect(lengths.slice(0, 7).map((l) => l.rush)).toEqual([16, 18, 20, 22, 24, 24, 24]);
    expect(lengths.slice(0, 7).every((l) => l.build === 8 && l.breather === 5)).toBe(true);
  });

  it("the beat speeds up through the build-up, is fastest in the rush, faster each wave, and stops in calm and breather", () => {
    const b = (k: number) => beatAt(SWIPE_RULES, k);
    expect(b(1)).toBeNull();
    expect(b(39)).toBeNull();
    expect(b(15)).toBe(2600);
    expect(b(22)).toBe(1600);
    expect(b(18)!).toBeLessThan(2600);
    expect(b(23)).toBe(1100);
    expect(phaseAt(SWIPE_RULES, 43 + 26).phase).toBe("rush");
    expect(b(43 + 26)).toBe(968); // 12% faster each wave
    expect(Math.min(...Array.from({ length: 1500 }, (_, k) => b(k + 1) ?? 9999))).toBe(300); // never below the fastest beat
    expect(beatAt(PLAIN_RULES, 30)).toBeNull();
  });

  it("rush swipes score double", () => {
    const rules = SWIPE_RULES;
    const board = { ...newSwipeGame(5, rules), cells: [{ id: 90, v: 4 }, { id: 91, v: 4 }, ...Array(14).fill(null)] };
    const calm = swipe({ ...board, moves: 0 }, "left")!;
    const rush = swipe({ ...board, moves: 24 }, "left")!;
    expect(phaseAt(rules, 25).phase).toBe("rush");
    expect(rush.points).toBe(calm.points * 2);
  });

  it("a rush brings an extra tile after every fifth swipe, by the count alone", () => {
    const at = Array.from({ length: 86 }, (_, i) => i + 1).filter((k) => extraAt(SWIPE_RULES, k));
    expect(at).toEqual([27, 32, 37, 73, 78, 83]);
    let s = newSwipeGame(77), seen = 0;
    for (let k = 0; !s.over && k < 60; k++) {
      const r = swipe(s, DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x))!)!;
      if (r.extra) {
        seen++;
        expect(extraAt(SWIPE_RULES, r.state.moves)).toBe(true);
        expect(r.extra.v).toBe(tileAfterNext(s)); // shown before the swipe
        expect(r.state.dropped).toBe(false); // it doesn't use up the beat's one drop
      }
      s = r.state;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("a dropped tile lands in the top row, nearest the middle, without anything sliding", () => {
    const s0 = { ...newSwipeGame(9), cells: Array(16).fill(null) };
    expect(dropSpot(s0)).toBe(1);
    const s1 = { ...s0, cells: s0.cells.map((c, i) => (i === 1 ? { id: 80, v: 2 } : c)) };
    expect(dropSpot(s1)).toBe(2);
    const full = { ...s0, cells: s0.cells.map((_, i) => (i < 4 ? { id: 70 + i, v: 1 + (i % 2) } : null)) };
    expect(dropSpot(full)).toBe(5);
    const g = newSwipeGame(9);
    const d = drop(g)!;
    expect(d.state.moves).toBe(g.moves);
    expect(d.state.cells[d.spawn!.at]).toEqual({ id: g.nextId, v: g.next });
    expect(d.state.cells.filter(Boolean).length).toBe(g.cells.filter(Boolean).length + 1);
  });

  it("at most one tile drops per swipe (Dec 20): after a drop, the next drop waits for a swipe", () => {
    const g = newSwipeGame(9);
    const d1 = drop(g)!;
    expect(d1.state.dropped).toBe(true);
    expect(drop(d1.state)).toBeNull();
    const dir = DIRS.find((x) => canSwipe(d1.state, x))!;
    const after = swipe(d1.state, dir)!.state;
    expect(after.dropped).toBe(false);
    expect(drop(after)).not.toBeNull();
  });

  it("drops never change which tiles you get: same seed, same order of tiles, with or without drops", () => {
    const entering = (withDrops: boolean) => {
      let s = newSwipeGame(4242);
      const out: number[] = [];
      for (let k = 0; out.length < 40 && !s.over; k++) {
        if (withDrops && k % 3 === 2 && !s.dropped) {
          const d = drop(s);
          if (!d) break;
          if (d.spawn) out.push(d.spawn.v);
          s = d.state;
          if (needsGift(s)) break;
          continue;
        }
        const dir = DIRS.map((_, i) => DIRS[(i + k) % 4]).find((x) => canSwipe(s, x));
        if (!dir) break;
        const r = swipe(s, dir)!;
        if (r.spawn.at >= 0) out.push(r.spawn.v);
        if (r.extra) out.push(r.extra.v);
        s = r.state;
      }
      return out;
    };
    const a = entering(false), b = entering(true);
    const len = Math.min(a.length, b.length);
    expect(len).toBeGreaterThan(20);
    expect(b.slice(0, len)).toEqual(a.slice(0, len));
  });
});

describe("gifts (Loai, Dec 26): earned by long chains, never by dice", () => {
  const RUSH = 24, CALM = 4; // swipe counts after which the coming swipe is in the first rush / the first calm
  const board = (cells: number[], extra: Partial<SwipeState> = {}): SwipeState => ({
    ...newSwipeGame(1), next: 1, nextId: 99, cells: cells.map((v, i) => (v ? { id: i + 1, v } : null)), ...extra,
  });
  // 1+1 = 2, then the 2, the 3 and (for a chain of 5) the 4 and 5 around that square join in
  const chain4 = [1, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  /** Plays random boards and returns the first swipe whose chain has exactly `links` links. */
  function find(links: number, moves: number): [SwipeState, (typeof DIRS)[number]] {
    let seed = 1;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) / 0x7fffff;
    for (;;) {
      const s = board(Array.from({ length: 16 }, () => (rnd() < 0.2 ? 0 : 1 + Math.floor(rnd() * 6))), { moves });
      for (const d of DIRS) if ((swipe(s, d)?.chains.length ?? 0) + 1 === links) return [s, d];
    }
  }

  it("a chain of 4 in a rush wins a hammer, once per rush; outside a rush, or with 3 links, nothing", () => {
    expect(swipe(board(chain4, { moves: RUSH }), "left")!.won).toBeNull(); // a chain of 2
    const [s, d] = find(4, RUSH);
    expect(phaseAt(s.rules, s.moves + 1).phase).toBe("rush");
    const r = swipe(s, d)!;
    expect(r.won).toBe("hammer");
    expect(r.state.hammer).toBe(true);
    expect(swipe({ ...s, hammerWon: true }, d)!.won).toBeNull();
    expect(swipe({ ...s, moves: CALM }, d)!.won).toBeNull();
    const [s3, d3] = find(3, RUSH);
    expect(swipe(s3, d3)!.won).toBeNull();
    // the breather makes the next rush's hammer possible again
    const rest = swipe(board(chain4, { moves: 38, hammerWon: true }), "left")!.state;
    expect(rest.hammerWon).toBe(false);
  });

  it("the first chain of 5 wins the bomb, at any time, once per game", () => {
    const [s, d] = find(5, CALM);
    const r = swipe(s, d)!;
    expect(r.won).toBe("bomb");
    expect(r.state.bomb).toBe(true);
    expect(swipe({ ...s, bombWon: true }, d)!.won).toBeNull();
  });

  it("the hammer breaks every rock and nothing else; without rocks it stays in hand", () => {
    const s = board([1, 5, 2, 0, 3, 6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 4], { moves: 38 + 200, hammer: true }); // level 5 or so
    const floor = floorAt(SWIPE_RULES, s.moves);
    const r = useGift(s, "hammer")!;
    expect(r.gone.length).toBe(s.cells.filter((t) => t && t.v < floor).length);
    expect(r.state.cells.every((t) => !t || t.v >= floor)).toBe(true);
    expect([r.state.hammer, r.state.moves, r.state.score]).toEqual([false, s.moves, s.score]);
    expect(useGift(board(chain4, { hammer: true }), "hammer")).toBeNull();
    expect(useGift(s, "bomb")).toBeNull(); // not in hand
  });

  it("the bomb leaves only the biggest tile, and never changes which tiles come next", () => {
    const s = board([1, 5, 2, 0, 3, 6, 0, 0, 0, 0, 1, 0, 6, 0, 0, 4], { bomb: true });
    const r = useGift(s, "bomb")!;
    expect(r.state.cells.map((t, i) => (t ? [i, t.v] : null)).filter(Boolean)).toEqual([[5, 6]]);
    expect([r.state.next, r.state.rng, r.state.deck]).toEqual([s.next, s.rng, s.deck]);
    expect(DIRS.some((d) => canSwipe(r.state, d))).toBe(true);
  });

  it("with a gift that helps, a stuck board waits instead of ending; a tile without room waits too", () => {
    const full = [5, 6, 5, 6, 6, 5, 6, 5, 5, 6, 5, 6, 6, 5, 6, 7];
    const s = board(full, { bomb: true });
    expect(needsGift(s)).toBe(true);
    expect(drop(board(full))).toBeNull(); // no gift: lost
    const d = drop(s)!;
    expect([d.spawn, d.state.full, d.state.over]).toEqual([null, true, false]);
    expect(swipe(d.state, "left")).toBeNull();
    const r = useGift(d.state, "bomb")!;
    expect(r.spawn!.v).toBe(s.next); // the waiting tile drops in
    expect([r.state.full, r.state.dropped]).toEqual([false, true]);
    // a hammer without rocks can't help
    expect(giftWorks(board(full, { hammer: true }), "hammer")).toBe(false);
    expect(drop(board(full, { hammer: true }))).toBeNull();
  });

  it("the Daily has no gifts", () => {
    const [s, d] = find(5, RUSH);
    expect(swipe({ ...s, rules: PLAIN_RULES }, d)!.won).toBeNull();
  });
});
