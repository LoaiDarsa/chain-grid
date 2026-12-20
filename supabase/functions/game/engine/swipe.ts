// Copied from src/engine/swipe.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * Swipe & Chain: the game (since Dec 17). Levels added Dec 18.
 *
 * Loai's testers found tap-to-place slow: most moves did nothing visible. Here every swipe moves the whole board:
 *  - Swipe: all tiles slide as far as they can. Two equal numbers that collide merge into the next number
 *    (each tile merges once per swipe).
 *  - Chain (our twist): a tile that just merged and now touches equal numbers merges with them too, again and
 *    again. One swipe can set off a chain reaction.
 *  - Fair dealer: the next tile is shown. Tiles come from a shuffled bag (every bag holds the same tiles). The new
 *    tile enters on the edge you swiped away from, at the empty square nearest that edge's middle (a fixed rule,
 *    never aimed at the player).
 *  - Balance (Dec 20): endless levels, one drop per swipe, waves of 47; chosen with the balance lab in scripts/balance.
 *  - Levels (Dec 18, Loai: "everyone stops at the same score", then "too easy, keep it hard"): every `levelEvery`
 *    swipes the level goes up and new tiles step up by one (1-2-3, then 2-3-4 ...), up to `levelMax` steps. Tiles
 *    left below the lowest value in force become STONES: a stone breaks (for a few points) when a merge happens right
 *    next to it, and two equal stones can still merge. Levels depend only on the swipe count: the same for everyone.
 *  - Game over when no swipe moves anything.
 * Pure: no DOM, no Math.random; the deck is shuffled with the seeded RNG only.
 */
import { nextRandom, type RngState } from "./rng.ts";

export type Dir = "up" | "down" | "left" | "right";
export const DIRS: Dir[] = ["up", "down", "left", "right"];

export interface Tile {
  id: number;
  v: number;
}

export interface SwipeRules {
  size: number;
  /** The bag: how many of each tile value (index 0 = 1s). */
  bag: number[];
  /** Tiles on the board at the start. */
  start: number;
  /** Chain reactions on (our twist) or off (plain swipe-merge). */
  chains: boolean;
  /** Swipes per level (no levels if left out). */
  levelEvery?: number;
  /** Highest level step (level 0 deals the bag as written). */
  levelMax?: number;
  /** Tiles left below the lowest value in force: "smash" (default) = stones that break when a merge happens next to
   *  them; "now" = clear at once when the level goes up (Dec 18 first try: too easy); "never" = they just stay. */
  levelClear?: "smash" | "now" | "never";
  /** Waves (Dec 18, Loai: "a rush that builds up, goes fast for a while, then calms down", like Piano Tiles).
   *  Each wave is `length` swipes: calm until position `build`, build-up until `rush`, RUSH until `breather`, then a
   *  breather to the end. Positions are 0-based within the wave and depend only on the swipe count. With waves, the
   *  level goes up at the start of each breather (so levelEvery should equal `length`). In the build-up and the rush a
   *  beat runs (in the game screen): miss it and a tile drops in by itself (see `drop`). Rush points are multiplied. */
  waves?: {
    length: number;
    build: number;
    rush: number;
    breather: number;
    /** Points multiplier during the rush. */
    rushPoints: number;
    /** Beat in ms: the build-up speeds up from buildFrom to buildTo; the rush beat starts at rushBeat and gets
     *  `faster` times quicker each wave, never below `fastest`. */
    buildFrom: number;
    buildTo: number;
    rushBeat: number;
    faster: number;
    fastest: number;
  };
}

// The free game (balance study Dec 20, see DECISIONS.md and scripts/balance/): waves of 47 swipes (calm 12, build-up
// 10, rush 20 with points x2, breather 5). The level goes up at each breather and never stops (tiles keep stepping up,
// so there is no ceiling); the rush beat starts at 0.9 s and gets 10% faster each wave, down to 0.3 s. At most one
// tile drops per swipe. The bag holds five 1s, four 2s and three 3s.
export const SWIPE_RULES: SwipeRules = {
  size: 4,
  bag: [5, 4, 3],
  start: 3,
  chains: true,
  levelEvery: 47,
  levelMax: 1000,
  levelClear: "smash",
  waves: { length: 47, build: 12, rush: 22, breather: 42, rushPoints: 2, buildFrom: 2200, buildTo: 1300, rushBeat: 900, faster: 0.9, fastest: 300 },
};
/** Bumped whenever SWIPE_RULES change, so a free game saved under old rules is not replayed with new ones. */
export const FREE_RULES_VERSION = 2;
/** The plain rules (no levels, no waves): the Daily uses these, so its 40 calm swipes never change. */
export const PLAIN_RULES: SwipeRules = { size: 4, bag: [6, 4, 2], start: 3, chains: true };

export type Phase = "calm" | "build" | "rush" | "breather";
/** The phase of swipe number `swipeNo` (1 = first swipe), its wave (0-based) and how many swipes of it are left. */
export function phaseAt(rules: SwipeRules, swipeNo: number): { phase: Phase; wave: number; left: number } {
  const w = rules.waves;
  if (!w) return { phase: "calm", wave: 0, left: Infinity };
  const pos = (swipeNo - 1) % w.length;
  const wave = Math.floor((swipeNo - 1) / w.length);
  if (pos < w.build) return { phase: "calm", wave, left: w.build - pos };
  if (pos < w.rush) return { phase: "build", wave, left: w.rush - pos };
  if (pos < w.breather) return { phase: "rush", wave, left: w.breather - pos };
  return { phase: "breather", wave, left: w.length - pos };
}
/** The beat (ms) for swipe number `swipeNo`, or null when there is no clock (calm, breather, no waves). */
export function beatAt(rules: SwipeRules, swipeNo: number): number | null {
  const w = rules.waves;
  if (!w) return null;
  const { phase, wave } = phaseAt(rules, swipeNo);
  if (phase === "build") {
    const t = ((swipeNo - 1) % w.length - w.build) / Math.max(1, w.rush - w.build - 1);
    return Math.round(w.buildFrom + (w.buildTo - w.buildFrom) * t);
  }
  if (phase === "rush") return Math.max(w.fastest, Math.round(w.rushBeat * Math.pow(w.faster, wave)));
  return null;
}

/** The level step in force for the tile that enters on swipe number `swipeNo` (1 = first swipe). */
export function levelAt(rules: SwipeRules, swipeNo: number): number {
  if (!rules.levelEvery) return 0;
  // with waves the level goes up at the first swipe of each breather
  const offset = rules.waves ? rules.waves.length - rules.waves.breather - 1 : 0;
  return Math.min(rules.levelMax ?? 0, Math.max(0, Math.floor((swipeNo + offset) / rules.levelEvery)));
}
/** Swipes until the next level, or null at the top level (or with no levels). */
export function swipesToNextLevel(state: SwipeState): number | null {
  const r = state.rules;
  const now = levelAt(r, state.moves);
  if (!r.levelEvery || now >= (r.levelMax ?? 0)) return null;
  for (let k = 1; k <= r.levelEvery; k++) if (levelAt(r, state.moves + k) > now) return k;
  return null;
}
/** Every tile in one bag at a level step, in a fixed order (the bag is shuffled when dealt): each step adds 1. */
export function bagAt(rules: SwipeRules, step: number): number[] {
  const out: number[] = [];
  rules.bag.forEach((n, i) => {
    for (let k = 0; k < n; k++) out.push(i + 1 + step);
  });
  return out;
}
/** The lowest tile value in force after `moves` swipes; anything below it on the board is a stone. */
export const floorAt = (rules: SwipeRules, moves: number) => 1 + levelAt(rules, moves);
/** The different tile values the bag deals at a level step. */
export const levelTiles = (rules: SwipeRules, step: number) => [...new Set(bagAt(rules, step))].sort((a, b) => a - b);

export interface SwipeState {
  rules: SwipeRules;
  cells: (Tile | null)[];
  rng: RngState;
  /** The rest of the current bag, dealt from the front. */
  deck: number[];
  /** The tile that enters after the next swipe (shown to the player). */
  next: number;
  nextId: number;
  score: number;
  moves: number;
  /** Biggest number made so far. */
  top: number;
  over: boolean;
  /** A tile already dropped on the beat since the last swipe (at most one drop per swipe). */
  dropped?: boolean;
}

export interface SwipeResult {
  state: SwipeState;
  /** Every tile's slide (tiles that didn't move are left out). */
  slides: { id: number; from: number; to: number }[];
  /** Merges from the slide: `gone` slid into `id`, which now holds `v` at `at`. */
  merges: { id: number; gone: number; at: number; v: number }[];
  /** Chain waves after the slide: in each, tiles `gone` merge into `id` at `at`, making `v`. */
  chains: { id: number; gone: number[]; at: number; v: number; link: number }[][];
  spawn: { id: number; at: number; v: number };
  /** Stones that broke on this swipe (or, with levelClear "now", leftovers cleared by a level-up). */
  cleared: { id: number; at: number; v: number }[];
  /** The new level step if the level went up on this swipe. */
  levelUp: number | null;
  points: number;
}

function deal(state: { rng: RngState; deck: number[] }, rules: SwipeRules, step = 0): [number, RngState, number[]] {
  let rng = state.rng;
  let deck = state.deck;
  if (!deck.length) {
    const fresh = bagAt(rules, step);
    for (let i = fresh.length - 1; i > 0; i--) {
      let u: number;
      [u, rng] = nextRandom(rng);
      const j = Math.floor(u * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
    deck = fresh;
  }
  return [deck[0], rng, deck.slice(1)];
}

export function newSwipeGame(seed: number, rules: SwipeRules = SWIPE_RULES): SwipeState {
  const n = rules.size;
  const cells: (Tile | null)[] = Array(n * n).fill(null);
  let st = { rng: seed >>> 0, deck: [] as number[] };
  let id = 1;
  // Starting tiles on fixed squares spread over the board (the same every game), values from the bag.
  const spots = [n + 1, n * (n - 2) + n - 2, n - 1, n * (n - 1), 2 * n + 1, n * n - 1].slice(0, rules.start);
  for (const at of spots) {
    const [v, rng, deck] = deal(st, rules);
    st = { rng, deck };
    cells[at] = { id: id++, v };
  }
  const [next, rng, deck] = deal(st, rules);
  return { rules, cells, rng, deck, next, nextId: id, score: 0, moves: 0, top: Math.max(...cells.map((c) => c?.v ?? 0)), over: false, dropped: false };
}

/** The squares of each line, listed from the side tiles slide toward. */
function lines(n: number, dir: Dir): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < n; a++) {
    const line: number[] = [];
    for (let b = 0; b < n; b++) {
      if (dir === "left") line.push(a * n + b);
      else if (dir === "right") line.push(a * n + (n - 1 - b));
      else if (dir === "up") line.push(b * n + a);
      else line.push((n - 1 - b) * n + a);
    }
    out.push(line);
  }
  return out;
}

const neighbors = (i: number, n: number) => {
  const r = Math.floor(i / n), c = i % n, out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};

/** Points for making a tile of value v in a chain of length `link` (1 = a plain merge). */
export const swipePoints = (v: number, link: number) => v * v * 5 * link;

export function canSwipe(state: SwipeState, dir: Dir): boolean {
  const n = state.rules.size;
  for (const line of lines(n, dir)) {
    let seenEmpty = false;
    let prev = 0;
    for (const at of line) {
      const t = state.cells[at];
      if (!t) {
        seenEmpty = true;
        prev = 0;
        continue;
      }
      if (seenEmpty || t.v === prev) return true;
      prev = t.v;
    }
  }
  return false;
}

/** Swipe in a direction. Returns null if nothing would move. */
export function swipe(state: SwipeState, dir: Dir): SwipeResult | null {
  if (state.over || !canSwipe(state, dir)) return null;
  const n = state.rules.size;
  const cells: (Tile | null)[] = Array(n * n).fill(null);
  const slides: SwipeResult["slides"] = [];
  const merges: SwipeResult["merges"] = [];
  let points = 0;
  const fresh = new Set<number>(); // tiles made by a merge this swipe (they can start chains)
  for (const line of lines(n, dir)) {
    let w = 0; // where the next tile lands
    let last: Tile | null = null; // the tile at line[w-1] if it can still merge this swipe
    for (const at of line) {
      const t = state.cells[at];
      if (!t) continue;
      if (last && last.v === t.v) {
        const v = t.v + 1;
        const into = line[w - 1];
        cells[into] = { id: last.id, v };
        slides.push({ id: t.id, from: at, to: into });
        merges.push({ id: last.id, gone: t.id, at: into, v });
        points += swipePoints(v, 1);
        fresh.add(into);
        last = null;
        continue;
      }
      const to = line[w++];
      cells[to] = { ...t };
      if (to !== at) slides.push({ id: t.id, from: at, to });
      last = cells[to];
    }
  }
  // Chain reactions: a tile that just merged takes in every equal neighbour, and can keep going.
  const chains: SwipeResult["chains"] = [];
  if (state.rules.chains) {
    let active = [...fresh].sort((a, b) => a - b);
    let link = 2;
    while (active.length) {
      const wave: SwipeResult["chains"][number] = [];
      const next: number[] = [];
      const used = new Set<number>();
      for (const at of active) {
        const t = cells[at];
        if (!t || used.has(at)) continue;
        const same = neighbors(at, n).filter((j) => cells[j] && cells[j]!.v === t.v && !used.has(j));
        if (!same.length) continue;
        const v = t.v + 1;
        const gone = same.map((j) => cells[j]!.id);
        for (const j of same) {
          cells[j] = null;
          used.add(j);
        }
        cells[at] = { id: t.id, v };
        used.add(at);
        wave.push({ id: t.id, gone, at, v, link });
        points += swipePoints(v, link);
        next.push(at);
      }
      if (!wave.length) break;
      chains.push(wave);
      active = next;
      link++;
    }
  }
  // Level up: tiles below the new lowest value can never merge again, so they clear for points.
  const swipeNo = state.moves + 1;
  const step = levelAt(state.rules, swipeNo);
  const levelUp = step > levelAt(state.rules, state.moves) ? step : null;
  const cleared: SwipeResult["cleared"] = [];
  // Stones (levelClear "smash"): a tile below the lowest value in force breaks when a merge happens next to it.
  if ((state.rules.levelClear ?? "smash") === "smash") {
    const floor = floorAt(state.rules, state.moves);
    const hits = new Set<number>([...merges.map((m) => m.at), ...chains.flat().map((c) => c.at)]);
    for (const at of hits)
      for (const j of neighbors(at, n)) {
        const t = cells[j];
        if (t && t.v < floor) {
          cleared.push({ id: t.id, at: j, v: t.v });
          points += swipePoints(t.v, 1);
          cells[j] = null;
        }
      }
  }
  if (levelUp !== null && state.rules.levelClear === "now") {
    for (let i = 0; i < cells.length; i++) {
      const t = cells[i];
      if (t && t.v < 1 + step) {
        cleared.push({ id: t.id, at: i, v: t.v });
        points += swipePoints(t.v, 1);
        cells[i] = null;
      }
    }
  }
  // The new tile enters on the edge you swiped away from, at the empty square nearest that edge's middle.
  const far = lines(n, dir).map((line) => line[n - 1]);
  const mid = (n - 1) / 2;
  const open = far
    .map((at, k) => ({ at, k }))
    .filter(({ at }) => !cells[at])
    .sort((a, b) => Math.abs(a.k - mid) - Math.abs(b.k - mid) || a.k - b.k);
  let rng = state.rng;
  let deck = state.deck;
  let spawn = { id: state.nextId, at: -1, v: state.next };
  if (open.length) {
    spawn = { id: state.nextId, at: open[0].at, v: state.next };
    cells[spawn.at] = { id: spawn.id, v: spawn.v };
  }
  // The next tile comes from the bag of the level in force when it enters; a new level starts a fresh bag.
  const nextStep = levelAt(state.rules, swipeNo + 1);
  if (nextStep !== step) deck = [];
  let next: number;
  [next, rng, deck] = deal({ rng, deck }, state.rules, nextStep);
  // Rush: every point of this swipe counts more.
  if (state.rules.waves && phaseAt(state.rules, swipeNo).phase === "rush") points *= state.rules.waves.rushPoints;
  const top = Math.max(state.top, ...cells.map((c) => c?.v ?? 0));
  const after: SwipeState = {
    ...state,
    cells,
    rng,
    deck,
    next,
    nextId: state.nextId + 1,
    score: state.score + points,
    moves: swipeNo,
    top,
    over: false,
    dropped: false,
  };
  after.over = !DIRS.some((d) => canSwipe(after, d));
  return { state: after, slides, merges, chains, spawn, cleared, levelUp, points };
}

// ---------- Timed drops (waves) ----------

/** Where a dropped tile lands: the top row first, the empty square nearest the middle (ties: the left one), then the
 *  next row down. A fixed rule, never aimed. -1 if the board is full. */
export function dropSpot(state: SwipeState): number {
  const n = state.rules.size;
  const mid = (n - 1) / 2;
  for (let r = 0; r < n; r++) {
    const open = [...Array(n).keys()].filter((c) => !state.cells[r * n + c]).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
    if (open.length) return r * n + open[0];
  }
  return -1;
}

export interface DropResult {
  state: SwipeState;
  spawn: { id: number; at: number; v: number };
}
/** The beat ran out before a swipe: the next tile drops in at `dropSpot` without anything sliding. The swipe count
 *  does not change; the next tile is dealt from the same bag as always. At most one tile drops per swipe (Dec 20
 *  balance study: being slow costs one tile, never a pile of them); null if one already dropped or the board is full. */
export function drop(state: SwipeState): DropResult | null {
  if (state.over || state.dropped) return null;
  const at = dropSpot(state);
  if (at < 0) return null;
  const cells = state.cells.slice();
  const spawn = { id: state.nextId, at, v: state.next };
  cells[at] = { id: spawn.id, v: spawn.v };
  const step = levelAt(state.rules, state.moves + 1);
  const [next, rng, deck] = deal({ rng: state.rng, deck: state.deck }, state.rules, step);
  const after: SwipeState = { ...state, cells, rng, deck, next, nextId: state.nextId + 1, top: Math.max(state.top, spawn.v), dropped: true };
  after.over = !DIRS.some((d) => canSwipe(after, d));
  return { state: after, spawn };
}
