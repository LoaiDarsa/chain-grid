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
 *  - Waves: calm, build-up, RUSH, breather, each wave a little longer than the last. The level goes up at each breather and
 *    new tiles step up by one (1-2-3, then 2-3-4 ...), without end. Smaller tiles left behind turn to ROCK. Waves and
 *    levels depend only on the swipe count: the same for everyone. All numbers come from the lab in scripts/balance.
 *  - Rocks (Dec 26, Loai's rule): the number on a rock is how many hits it still needs, 3 at most. Every merge right
 *    beside it is one hit, and so is every further merge of a chain; at 0 it breaks. Rocks slide but never merge.
 *  - Gifts (Dec 26, Loai's idea): earned by long chains, never by dice. A hammer breaks every rock; the rare bomb clears
 *    all but the biggest tile.
 *  - Game over when no swipe moves anything and no gift in hand helps.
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
  /** Highest level step (no limit if left out). Levels come with waves. */
  levelMax?: number;
  /** Tiles left below the lowest value in force turn to rock, needing as many hits as their number, at most `max`.
   *  Left out: they stay ordinary tiles. */
  rocks?: { max: number };
  /** Waves (Dec 18, Loai: "a rush that builds up, goes fast for a while, then calms down", like Piano Tiles): swipes of
   *  calm, build-up, rush and breather, over and over, counted only in swipes. The level goes up at the start of each
   *  breather. In the build-up and the rush a beat runs (in the game screen): miss it and a tile drops in by itself (see
   *  `drop`). Rush points are multiplied. */
  waves?: {
    calm: number;
    build: number;
    rush: number;
    breather: number;
    /** Each wave's calm and rush are this many swipes longer than the last one's, for the first `waves` waves. */
    grow?: { calm: number; rush: number; waves: number };
    /** Points multiplier during the rush. */
    rushPoints: number;
    /** One extra tile drops in after every this many rush swipes (0 or left out = none). */
    extraEvery?: number;
    /** Beat in ms: the build-up speeds up from buildFrom to buildTo; the rush beat starts at rushBeat and gets
     *  `faster` times quicker each wave, never below `fastest`. */
    buildFrom: number;
    buildTo: number;
    rushBeat: number;
    faster: number;
    fastest: number;
  };
  /** Gifts for long chains: a chain of `hammer` links or more in a rush (once per rush) and the first chain of `bomb`
   *  links or more (once per game). One of each can be held. */
  gifts?: { hammer: number; bomb: number };
  /** Extra tiles (the Daily, Dec 25): pressure that rises on a fixed schedule, with no clock. Swipes are counted in
   *  stages of `stage`; in stage k one extra tile drops in (at `dropSpot`) after every `every[k]`-th swipe (0 = none).
   *  The last entry goes on for ever. The same for everyone; it never looks at the board, except that a full board
   *  gets no extra tile. */
  extras?: { stage: number; every: number[] };
}

// The free game (studies of Dec 25 and 26, see DECISIONS.md and scripts/balance/). First wave: calm 14, build-up 8, rush 16
// (points x2 and an extra tile every 5 swipes), breather 5; by the fifth wave the calm is 26 and the rush 24. The rush beat
// starts at 1.1 s and gets 12% faster each wave, down to 0.3 s. At most one tile drops per missed beat. Rocks need 3 hits at
// most: without a limit, late rocks are a wall. A chain of 4 in a rush happens in about a quarter of the rushes; a chain of 5
// in 3 to 6% of a beginner's or regular player's games and 11 to 19% of a strong player's.
export const SWIPE_RULES: SwipeRules = {
  size: 4,
  bag: [6, 4, 2],
  start: 3,
  chains: true,
  rocks: { max: 3 },
  gifts: { hammer: 4, bomb: 5 },
  waves: {
    calm: 14, build: 8, rush: 16, breather: 5, grow: { calm: 3, rush: 2, waves: 4 },
    rushPoints: 2, extraEvery: 5, buildFrom: 2600, buildTo: 1600, rushBeat: 1100, faster: 0.88, fastest: 300,
  },
};
/** Bumped whenever SWIPE_RULES change, so a free game saved under old rules is not replayed with new ones. */
export const FREE_RULES_VERSION = 5;
/** The plain rules (no levels, no waves): the Daily uses these, so its 40 calm swipes never change. */
export const PLAIN_RULES: SwipeRules = { size: 4, bag: [6, 4, 2], start: 3, chains: true };
/** The Daily since Dec 25 (study: scripts/balance/daily.c). No clock and no levels: play until you're stuck, while
 *  extra tiles come faster and faster. Swipes 1-30: none; 31-60: one every 5 swipes; then every 3, every 2, and from
 *  swipe 121 after every swipe. */
export const DAILY_RULES: SwipeRules = { ...PLAIN_RULES, extras: { stage: 30, every: [0, 5, 3, 2, 1] } };

/** Does an extra tile drop in after swipe number `swipeNo` (1 = first swipe)? Depends only on the count. */
export function extraAt(rules: SwipeRules, swipeNo: number): boolean {
  const x = rules.extras, w = rules.waves;
  if (swipeNo < 1) return false;
  if (w?.extraEvery) {
    const { phase, at } = phaseAt(rules, swipeNo);
    return phase === "rush" && (at + 1) % w.extraEvery === 0;
  }
  if (!x) return false;
  const every = extraEvery(rules, swipeNo);
  return every > 0 && (((swipeNo - 1) % x.stage) + 1) % every === 0;
}
/** The Daily: one extra tile per this many swipes at swipe number `swipeNo` (0 = none in this stage). */
export function extraEvery(rules: SwipeRules, swipeNo: number): number {
  const x = rules.extras;
  if (!x) return 0;
  return x.every[Math.min(x.every.length - 1, Math.floor((swipeNo - 1) / x.stage))];
}
/** How many swipes from now the next extra tile drops (1 = after the coming swipe), or null if none is near. */
export function swipesToExtra(state: SwipeState): number | null {
  for (let k = 1; k <= 200; k++) if (extraAt(state.rules, state.moves + k)) return k;
  return null;
}

export type Phase = "calm" | "build" | "rush" | "breather";
const PHASES: Phase[] = ["calm", "build", "rush", "breather"];
/** The phase of swipe number `swipeNo` (1 = first swipe), its wave (0-based), the swipe's place in the phase (0 = its
 *  first) and how many swipes of the phase are left, this one included. */
export function phaseAt(rules: SwipeRules, swipeNo: number): { phase: Phase; wave: number; at: number; left: number } {
  const w = rules.waves;
  if (!w) return { phase: "calm", wave: 0, at: swipeNo - 1, left: Infinity };
  let pos = Math.max(0, swipeNo - 1);
  for (let wave = 0; ; wave++) {
    const g = Math.min(wave, w.grow?.waves ?? 0);
    const long = { calm: w.calm + g * (w.grow?.calm ?? 0), build: w.build, rush: w.rush + g * (w.grow?.rush ?? 0), breather: w.breather };
    for (const phase of PHASES) {
      if (pos < long[phase]) return { phase, wave, at: pos, left: long[phase] - pos };
      pos -= long[phase];
    }
  }
}
/** The beat (ms) for swipe number `swipeNo`, or null when there is no clock (calm, breather, no waves). */
export function beatAt(rules: SwipeRules, swipeNo: number): number | null {
  const w = rules.waves;
  if (!w) return null;
  const { phase, wave, at } = phaseAt(rules, swipeNo);
  if (phase === "build") return Math.round(w.buildFrom + (w.buildTo - w.buildFrom) * (at / Math.max(1, w.build - 1)));
  if (phase === "rush") return Math.max(w.fastest, Math.round(w.rushBeat * Math.pow(w.faster, wave)));
  return null;
}

/** The level step in force for the tile that enters on swipe number `swipeNo` (1 = first swipe): one up at the first
 *  swipe of each breather. */
export function levelAt(rules: SwipeRules, swipeNo: number): number {
  if (!rules.waves || swipeNo < 1) return 0;
  const { phase, wave } = phaseAt(rules, swipeNo);
  return Math.min(rules.levelMax ?? Infinity, wave + (phase === "breather" ? 1 : 0));
}
/** Every tile in one bag at a level step, in a fixed order (the bag is shuffled when dealt): each step adds 1. */
export function bagAt(rules: SwipeRules, step: number): number[] {
  const out: number[] = [];
  rules.bag.forEach((n, i) => {
    for (let k = 0; k < n; k++) out.push(i + 1 + step);
  });
  return out;
}
/** The lowest tile value in force after `moves` swipes; anything below it on the board is a rock (rules.rocks). */
export const floorAt = (rules: SwipeRules, moves: number) => 1 + levelAt(rules, moves);
/** Tiles below this number are rocks after `moves` swipes (0 = there are no rocks). */
export const rockBelow = (rules: SwipeRules, moves: number) => (rules.rocks ? floorAt(rules, moves) : 0);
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
  /** Gifts in hand, and whether this rush's hammer and this game's bomb have been won already. */
  hammer?: boolean;
  bomb?: boolean;
  hammerWon?: boolean;
  bombWon?: boolean;
  /** The beat ran out on a full board: a gift must make room before the next swipe. */
  full?: boolean;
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
  /** The extra tile that dropped in after the swipe (rules.extras), if any. */
  extra: { id: number; at: number; v: number } | null;
  /** Every hit on a rock, in order: `left` hits remain (0 = it broke), `link` 1 = a plain merge, 2+ = that link of a chain. */
  rockHits: { id: number; at: number; left: number; link: number }[];
  /** The gift won with this swipe's chain, if any. */
  won: Gift | null;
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
  const rock = rockBelow(state.rules, state.moves);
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
      if (seenEmpty || (t.v === prev && t.v >= rock)) return true;
      prev = t.v;
    }
  }
  return false;
}

/** Swipe in a direction. Returns null if nothing would move. */
export function swipe(state: SwipeState, dir: Dir): SwipeResult | null {
  if (state.over || state.full || !canSwipe(state, dir)) return null;
  const n = state.rules.size;
  const cells: (Tile | null)[] = Array(n * n).fill(null);
  const slides: SwipeResult["slides"] = [];
  const merges: SwipeResult["merges"] = [];
  let points = 0;
  const rock = rockBelow(state.rules, state.moves); // tiles below this are rocks: they slide, but never merge
  const fresh = new Set<number>(); // tiles made by a merge this swipe (they can start chains)
  for (const line of lines(n, dir)) {
    let w = 0; // where the next tile lands
    let last: Tile | null = null; // the tile at line[w-1] if it can still merge this swipe
    for (const at of line) {
      const t = state.cells[at];
      if (!t) continue;
      if (last && last.v === t.v && t.v >= rock) {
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
  // Rocks: every merge right beside one takes a hit off it, chain links included.
  const rockHits: SwipeResult["rockHits"] = [];
  for (const m of [...merges.map(({ at }) => ({ at, link: 1 })), ...chains.flat()])
    for (const j of neighbors(m.at, n)) {
      const t = cells[j];
      if (!t || t.v >= rock) continue;
      points += swipePoints(t.v, 1);
      cells[j] = t.v > 1 ? { ...t, v: t.v - 1 } : null;
      rockHits.push({ id: t.id, at: j, left: t.v - 1, link: m.link });
    }
  // Level up: tiles below the new lowest number turn to rock.
  const swipeNo = state.moves + 1;
  const step = levelAt(state.rules, swipeNo);
  const levelUp = step > levelAt(state.rules, state.moves) ? step : null;
  if (levelUp !== null && state.rules.rocks) {
    const { max } = state.rules.rocks;
    for (let i = 0; i < cells.length; i++) if (cells[i] && cells[i]!.v < 1 + step && cells[i]!.v > max) cells[i] = { ...cells[i]!, v: max };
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
  const top = Math.max(state.top, ...cells.map((c) => c?.v ?? 0));
  const { phase } = phaseAt(state.rules, swipeNo);
  // Rush: every point of this swipe counts more.
  if (state.rules.waves && phase === "rush") points *= state.rules.waves.rushPoints;
  // Gifts, for long chains only: the first of `bomb` links or more in the game, and one of `hammer` or more per rush.
  const g = state.rules.gifts, longest = chains.length ? chains.length + 1 : 1;
  let won: Gift | null = null;
  if (g && longest >= g.bomb && !state.bombWon) won = "bomb";
  else if (g && longest >= g.hammer && !state.hammerWon && phase === "rush") won = "hammer";
  let after: SwipeState = {
    ...state,
    cells,
    rng,
    deck,
    next,
    nextId: state.nextId + 1,
    score: state.score + points,
    moves: swipeNo,
    top,
    hammer: state.hammer || won === "hammer",
    bomb: state.bomb || won === "bomb",
    hammerWon: phase !== "breather" && (state.hammerWon || won === "hammer"),
    bombWon: state.bombWon || won === "bomb",
    over: false,
    dropped: false,
  };
  after.over = lost(after);
  let extra: SwipeResult["extra"] = null;
  if (dropSpot(after) >= 0 && extraAt(state.rules, swipeNo)) {
    const d = drop(after);
    if (d?.spawn) {
      extra = d.spawn;
      after = { ...d.state, dropped: false };
    }
  }
  return { state: after, slides, merges, chains, spawn, extra, rockHits, won, levelUp, points };
}
const stuck = (s: SwipeState) => !DIRS.some((d) => canSwipe(s, d));
const lost = (s: SwipeState) => stuck(s) && !GIFTS.some((g) => giftWorks(s, g));

// ---------- Gifts ----------

export type Gift = "hammer" | "bomb";
export const GIFTS: Gift[] = ["hammer", "bomb"];
/** Is this gift in hand, and would it do anything now? (A hammer needs a rock, a bomb more than one tile.) */
export function giftWorks(state: SwipeState, g: Gift): boolean {
  if (state.over || !state[g]) return false;
  const rock = rockBelow(state.rules, state.moves), on = state.cells.filter((t) => t !== null);
  return g === "hammer" ? on.some((t) => t.v < rock) : on.length > 1;
}
/** Nothing can move (or a tile has no room), but a gift in hand can still save the game. */
export const needsGift = (state: SwipeState) => !state.over && (!!state.full || stuck(state));

export interface GiftResult {
  state: SwipeState;
  /** The tiles it took off the board. */
  gone: { id: number; at: number }[];
  /** The tile that was waiting for room and now drops in, if any. */
  spawn: DropResult["spawn"];
}
/** Use a gift. The hammer breaks every rock; the bomb clears everything but the biggest tile. No points, no swipe spent,
 *  and nothing about the coming tiles changes. */
export function useGift(state: SwipeState, g: Gift): GiftResult | null {
  if (!giftWorks(state, g)) return null;
  const rock = rockBelow(state.rules, state.moves);
  const biggest = Math.max(...state.cells.map((t) => t?.v ?? 0));
  const keep = state.cells.findIndex((t) => t?.v === biggest);
  const stays = (t: Tile, at: number) => (g === "hammer" ? t.v >= rock : at === keep);
  const gone = state.cells.flatMap((t, at) => (t && !stays(t, at) ? [{ id: t.id, at }] : []));
  const after: SwipeState = { ...state, cells: state.cells.map((t, at) => (t && stays(t, at) ? t : null)), [g]: false, full: false };
  const d = state.full ? drop(after) : null;
  return { state: d?.state ?? after, gone, spawn: d?.spawn ?? null };
}

/** The tile dealt after `state.next` (shown when an extra tile is about to drop, so nothing comes as a surprise). */
export function tileAfterNext(state: SwipeState): number {
  const step = levelAt(state.rules, state.moves + 2);
  const fresh = step !== levelAt(state.rules, state.moves + 1);
  return deal({ rng: state.rng, deck: fresh ? [] : state.deck }, state.rules, step)[0];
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
  /** Null when the board is full but a gift in hand can make room: the tile then waits (`state.full`). */
  spawn: { id: number; at: number; v: number } | null;
}
/** The beat ran out before a swipe: the next tile drops in at `dropSpot` without anything sliding. The swipe count
 *  does not change; the next tile is dealt from the same bag as always. At most one tile drops per swipe (Dec 20
 *  balance study: being slow costs one tile, never a pile of them); null if one already dropped, or if the
 *  board is full and no gift can help (the game is lost). */
export function drop(state: SwipeState): DropResult | null {
  if (state.over || state.dropped || state.full) return null;
  const at = dropSpot(state);
  if (at < 0) return GIFTS.some((g) => giftWorks(state, g)) ? { state: { ...state, full: true }, spawn: null } : null;
  const cells = state.cells.slice();
  const spawn = { id: state.nextId, at, v: state.next };
  cells[at] = { id: spawn.id, v: spawn.v };
  const step = levelAt(state.rules, state.moves + 1);
  const [next, rng, deck] = deal({ rng: state.rng, deck: state.deck }, state.rules, step);
  const after: SwipeState = { ...state, cells, rng, deck, next, nextId: state.nextId + 1, top: Math.max(state.top, spawn.v), dropped: true };
  after.over = lost(after);
  return { state: after, spawn };
}
