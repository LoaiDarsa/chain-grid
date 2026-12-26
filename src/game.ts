/**
 * The game screen: the board, swipes, the beat, and the two ways to play.
 *  - free: endless, in waves (calm, build-up, rush, breather), with a level up at every breather.
 *  - daily: the day's game, the same for everyone; extra tiles drop in on a fixed schedule; one counted try.
 * Both are saved as their list of actions after every one, and rebuilt by replaying them (the engine is deterministic).
 * A coloured label, the bar and the frame of the board show how much pressure there is.
 */
import { randomSeed } from "./engine/rng";
import {
  beatAt, canSwipe, DIRS, drop, dropSpot, extraEvery, FREE_RULES_VERSION, GIFTS, giftWorks, levelAt, levelTiles, needsGift, newSwipeGame, phaseAt,
  rockBelow, swipe, swipesToExtra, tileAfterNext, useGift, type Dir, type Gift, type Phase, type GiftResult, type SwipeResult, type SwipeState,
} from "./engine/swipe";
import { chainLength, DAILY_VERSION, dailyNumber, dailyStars, dateOfDaily, replayDaily, STAR_LINES } from "./engine/swipe-daily";
import { chime, crack, drum, fanfare, mergeSound, Particles, sleep, slideSound, still, thud, tick, vibrate } from "./ui/effects";
import { setMood } from "./ui/music";
import { icon, stars } from "./ui/icons";
import { sheetOpen } from "./ui/sheet";
import { tileBits, tileLook, tileStyle } from "./ui/tiles";
import { dayDirs, dayRecord, loadFree, markSeen, progress, putDay, saveFree, saveProgress, seenCount, settings, type FreeRun } from "./store";
import { sendStats } from "./online";

const $ = (id: string) => document.getElementById(id)!;
const board = $("board");
const fx = new Particles($("fx") as HTMLCanvasElement);
export const fmt = (n: number) => n.toLocaleString("en-US");
const SLIDE_MS = 110;

export type Mode = "free" | "daily";
export interface Ending {
  mode: Mode;
  state: SwipeState;
  level: number;
  seconds: number;
  newBest: boolean;
  /** The beat ran out with no room left for the tile. */
  noRoom: boolean;
  day: number;
}
let onEnd: (e: Ending) => void = () => undefined;
export const whenOver = (f: (e: Ending) => void) => void (onEnd = f);
let onFirstRock: () => void = () => undefined;
export const whenFirstRock = (f: () => void) => void (onFirstRock = f);

let mode: Mode = "free";
let state: SwipeState;
let busy = false;
let pending: Dir | Gift | null = null;
/** Goes up whenever a game is opened or left, so animations still running know they are no longer wanted. */
let visit = 0;
const tiles = new Map<number, HTMLDivElement>();

let free: FreeRun = { seed: 1, dirs: [], v: FREE_RULES_VERSION, t: 0, b: 0 };
/** Practice (?try=gifts): a board with rocks and both gifts in hand. Nothing about it is saved or counted. */
let trial = false;
const keepFree = (r: FreeRun | null) => void (trial || saveFree(r));
let day = 0; // fixed when the Daily opens, so a run that crosses midnight stays on its day
let dayMoves: Dir[] = [];
let bestChain = 1;
let daySeconds = 0;
let lastAct = 0;

export const playing = () => !$("game").hidden && !sheetOpen();
const finished = () => state.over;

// ---- layout: positions as % of the board, so it scales with the screen ----
const N = 4;
const GAP = 2.6;
const CELL = (100 - GAP * (N + 1)) / N;
const pos = (k: number) => GAP + k * (CELL + GAP);
function place(el: HTMLElement, at: number) {
  el.style.left = `${pos(at % N)}%`;
  el.style.top = `${pos(Math.floor(at / N))}%`;
  el.style.width = el.style.height = `${CELL}%`;
}
function center(at: number) {
  const r = board.getBoundingClientRect();
  return { x: ((pos(at % N) + CELL / 2) / 100) * r.width, y: ((pos(Math.floor(at / N)) + CELL / 2) / 100) * r.height };
}
export function paint(el: HTMLElement, v: number) {
  el.textContent = String(v);
  const t = tileLook(progress.set, v);
  el.style.setProperty("--tile", t.color);
  el.style.setProperty("--lip", t.lip);
  el.style.setProperty("--ring", t.ring);
  el.style.color = t.ink;
  el.classList.toggle("long", v > 99);
}
/** A small tile inside text. */
export const chip = (v: number) =>
  `<span class="chip" style="${tileStyle(progress.set, v)}">${v}</span>`;

function makeTile(id: number, v: number, at: number): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "tile";
  paint(el, v);
  place(el, at);
  board.append(el);
  tiles.set(id, el);
  return el;
}
const restart = (el: HTMLElement, cls: string) => {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
};
for (let i = 0; i < N * N; i++) {
  const w = document.createElement("div");
  w.className = "bed";
  place(w, i);
  board.prepend(w);
}
export function drawBoard() {
  board.querySelectorAll(".tile, .sign, .float").forEach((el) => el.remove());
  tiles.clear();
  state.cells.forEach((t, at) => t && makeTile(t.id, t.v, at));
  markRocks();
}

// ---- where the next tile will enter: a small copy waits outside the board beside that square, for each direction ----
const OPPOSITE: Record<Dir, Dir> = { left: "right", right: "left", up: "down", down: "up" };
const peeks = new Map<Dir, HTMLDivElement>(
  DIRS.map((d) => {
    const el = document.createElement("div");
    el.className = `peek from-${OPPOSITE[d]}`;
    el.setAttribute("aria-hidden", "true");
    board.append(el);
    return [d, el];
  }),
);
function updatePeeks() {
  for (const [d, el] of peeks) {
    el.classList.remove("go");
    const r = finished() ? null : swipe(state, d);
    el.hidden = !r || r.spawn.at < 0;
    if (!r || el.hidden) continue;
    paint(el, state.next);
    const at = r.spawn.at;
    const midX = `${pos(at % N) + CELL / 2}%`, midY = `${pos(Math.floor(at / N)) + CELL / 2}%`;
    // the tile comes in from the edge you swipe away from
    const [left, top] = d === "left" ? ["100%", midY] : d === "right" ? ["0%", midY] : d === "up" ? [midX, "100%"] : [midX, "0%"];
    el.style.left = left;
    el.style.top = top;
  }
  aim(null);
}
/** While a finger is moving: the peek for that direction grows, the others fade. */
function aim(d: Dir | null) {
  peeks.forEach((el, k) => {
    el.classList.toggle("aim", d === k);
    el.classList.toggle("dim", d !== null && d !== k);
  });
}

// ---- what the screen says ----
/** The Daily's five stages, in the same colours as the free game's phases. */
const STAGES = ["calm", "calm", "build", "build", "rush"] as const;
export const setPhase = (p: string) => void (document.body.dataset.phase = p);
const swipes = (k: number) => `${k} swipe${k === 1 ? "" : "s"}`;

function hud() {
  $("score").textContent = fmt(state.score);
  const next = $("next");
  paint(next, state.next);
  restart(next, "land");
  updatePeeks();
  markRocks();
  showGifts();
  const after = $("after");
  const left = swipesToExtra(state);
  after.hidden = left !== 1;
  if (left === 1) paint($("afterTile"), tileAfterNext(state));
  if (mode === "free") {
    $("rightLabel").textContent = "Best";
    $("rightValue").textContent = fmt(Math.max(progress.best.score, state.score));
    const ph = phaseAt(state.rules, state.moves + 1);
    const words: Record<Phase, [string, string]> = {
      calm: ["Calm", `Build-up in ${swipes(ph.left)}`],
      build: ["Build-up", `Rush in ${swipes(ph.left)}`],
      rush: ["Rush ×2", `${ph.left} left`],
      breather: ["Breather", swipes(ph.left)],
    };
    [$("phase").textContent, $("phaseNote").textContent] = words[ph.phase];
    $("phaseRight").innerHTML = `Level ${levelAt(state.rules, state.moves) + 1}`;
    setPhase(ph.phase);
    setMood(settings.music ? ph.phase : "off");
  } else {
    const every = extraEvery(state.rules, state.moves + 1);
    const got = dailyStars(state.score);
    $("rightLabel").textContent = got === 3 ? "All three" : got === 2 ? "Third star" : got === 1 ? "Second star" : "First star";
    $("rightValue").textContent = got === 3 ? "Done" : fmt(STAR_LINES[got]);
    $("phase").textContent = `Daily ${day}`;
    $("phaseNote").textContent = left === 1 ? "Extra tile this swipe" : every ? `Extra tile in ${swipes(left!)}` : `Extra tiles start in ${swipes(left!)}`;
    $("phaseRight").innerHTML = stars(got, 20);
    const stage = Math.min(4, Math.floor(state.moves / 30));
    setPhase(STAGES[stage]);
    setMood(settings.music ? STAGES[stage] : "off");
  }
  coach();
}

/** One line under the board that explains what is happening, each only the first few times. */
let hint = "";
function coach() {
  const n = progress.best.games;
  let key = "", text = "";
  if (mode === "daily") {
    if (state.moves < 30) [key, text] = ["d1", "No clock here. From swipe 31, extra tiles drop in at the top, more and more often."];
    else if (state.moves < 45) [key, text] = ["d2", "The small tile beside Next is the extra one. It lands at the top, nearest the middle."];
  } else {
    const ph = phaseAt(state.rules, state.moves + 1).phase;
    const rocks = state.cells.some((t) => t && t.v < rockBelow(state.rules, state.moves));
    const news = (k: string) => k === hint || seenCount(k) < 3;
    if (needsGift(state)) {
      const g = GIFTS.filter((x) => giftWorks(state, x));
      $("coach").textContent = `Stuck! Tap your ${g.join(" or your ")}.`;
      return void (hint = "stuck");
    }
    if (state.bomb && news("bomb")) [key, text] = ["bomb", "You won the bomb! Tap it when you need it: only your biggest tile stays."];
    else if (state.hammer && news("hammer")) [key, text] = ["hammer", "You won a hammer. Tap it when you want to break every rock."];
    else if (ph === "build") [key, text] = ["build", "Swipe before the bar runs out, or a tile drops in at the marked square."];
    else if (ph === "rush") [key, text] = ["rush", "Points count double, but extra tiles drop in. A ×4 chain wins a hammer."];
    else if (rocks) [key, text] = ["rock", "The number on a rock is the hits it needs. Every merge right beside it is one."];
    else if (n === 0 && state.moves < 5) [key, text] = ["how1", "Swipe to slide every tile. Equal numbers that meet become the next number."];
    else if (n === 0 && state.moves < 12) [key, text] = ["how2", "A new number touching its equal merges again. That is a chain, and it pays more."];
    else if (n < 5) [key, text] = ["corner", "Keep your biggest tile in a corner, with the next biggest beside it."];
  }
  if (key && seenCount(key) >= 4) text = "";
  if (key !== hint) {
    if (text) markSeen(key);
    hint = key;
  }
  $("coach").textContent = text;
}

// ---- the beat (free game): in the build-up and the rush, wait too long and the next tile drops in at the top ----
let beatTimer = 0;
let tickTimer = 0;
export function stopBeat() {
  clearTimeout(beatTimer);
  clearTimeout(tickTimer);
  const fill = $("beatFill");
  fill.style.transition = "none";
  fill.style.transform = "none";
  $("beat").classList.add("off");
  board.querySelector(".mark")?.remove();
}
/** Starts the beat for the coming swipe, if this part of the wave has one. `grace` adds time (after a pause). */
function armBeat(grace = 0) {
  stopBeat();
  if (mode !== "free" || finished() || !playing() || state.dropped || needsGift(state)) return;
  const ms = beatAt(state.rules, state.moves + 1);
  if (ms === null) return;
  const total = ms + grace;
  const fill = $("beatFill");
  $("beat").classList.remove("off");
  void fill.offsetWidth;
  fill.style.transition = `transform ${total}ms linear`;
  fill.style.transform = "scaleX(0)";
  const at = dropSpot(state);
  if (at >= 0) {
    const mark = document.createElement("div");
    mark.className = "mark";
    place(mark, at);
    mark.style.animationDuration = `${total}ms`;
    board.append(mark);
  }
  if (total > 700) tickTimer = window.setTimeout(tick, total - 350);
  beatTimer = window.setTimeout(onBeat, total);
}
async function onBeat() {
  if (!playing() || mode !== "free" || finished() || state.dropped) return;
  if (busy) return void (beatTimer = window.setTimeout(onBeat, 60));
  const here = visit;
  stopBeat();
  const d = drop(state);
  free.dirs.push("x");
  if (!d) {
    // no room for the tile: the game is lost
    state = { ...state, over: true };
    return finish(true, 0);
  }
  state = d.state;
  clockOn();
  if (state.over) record();
  else keepFree(free);
  if (!d.spawn) return hud(), stuck(); // no room, but a gift can make some: the tile waits
  busy = true;
  makeTile(d.spawn.id, d.spawn.v, d.spawn.at).classList.add("enter-from-up", "dropped");
  thud();
  vibrate(8);
  hud();
  await sleep(140);
  if (here !== visit) return;
  if (state.over) return finish(false, 400);
  busy = false;
  if (needsGift(state)) return stuck();
  nextPending();
  // no new beat until the next swipe (at most one drop per swipe)
}
export function resume(grace = 900) {
  board.classList.remove("covered");
  if (!$("game").hidden && !busy) armBeat(grace);
}
export function hold() {
  stopBeat();
  board.classList.add("covered"); // a pause is a rest, not thinking time: the tiles are hidden
}

/** Seconds actually played: long waits count for 20 seconds at most. */
function clockOn() {
  const now = performance.now();
  const s = Math.min(20, Math.max(0, (now - lastAct) / 1000));
  lastAct = now;
  if (mode === "free") free.t += s;
  else daySeconds += s;
}

// ---- opening and leaving ----
function show() {
  visit++;
  busy = false;
  pending = null;
  start = null;
  lastAct = performance.now();
  $("home").hidden = true;
  $("game").hidden = false;
  board.classList.remove("covered");
  hint = "";
  drawBoard();
  hud();
  if (needsGift(state)) stuck();
  armBeat(900);
}
export function leave() {
  visit++;
  busy = false;
  pending = null;
  stopBeat();
}
const freshFree = (): FreeRun => ({ seed: randomSeed() >>> 0 || 1, dirs: [], v: FREE_RULES_VERSION, t: 0, b: progress.best.score });

/** The free game waiting to be continued, if there is one. */
export function savedFree(): FreeRun | null {
  const r = loadFree();
  return r && r.v === FREE_RULES_VERSION && r.dirs.length ? r : null;
}
export function playFree(fresh = false) {
  mode = "free";
  trial = false;
  const saved = fresh ? null : savedFree();
  free = saved ?? freshFree();
  state = newSwipeGame(free.seed);
  for (let i = 0; i < free.dirs.length; i++) {
    const a = free.dirs[i];
    const r = a === "x" ? drop(state) : a === "hammer" || a === "bomb" ? useGift(state, a) : swipe(state, a);
    if (!r) {
      free.dirs.length = i;
      break;
    }
    state = r.state;
  }
  if (state.over) {
    free = freshFree();
    state = newSwipeGame(free.seed);
  }
  keepFree(free);
  show();
}
export function playTrial() {
  mode = "free";
  trial = true;
  free = freshFree();
  const cells = [9, 1, 8, 3, 2, 7, 3, 6, 1, 0, 2, 5, 0, 0, 6, 0].map((v, i) => (v ? { id: 900 + i, v } : null));
  state = { ...newSwipeGame(free.seed), cells, moves: 141, next: 5, deck: [], top: 9, hammer: true, bomb: true, bombWon: true };
  show();
}
export function playDaily() {
  mode = "daily";
  trial = false;
  day = dailyNumber(new Date());
  const rec = dayRecord(day);
  dayMoves = dayDirs(rec);
  const r = replayDaily(dateOfDaily(day), dayMoves);
  state = r.state;
  bestChain = r.bestChain;
  daySeconds = 0;
  show();
}

// ---- playing a swipe ----
/** Stores where the game stands. Called before any animation, so closing the game at any moment loses nothing. */
function record() {
  if (trial) return;
  const b = progress.best;
  if (mode === "free") {
    b.score = Math.max(b.score, state.score);
    b.top = Math.max(b.top, state.top);
    if (state.over) {
      b.games++;
      keepFree(null);
      saveProgress();
      void sendStats({
        mode, rules: FREE_RULES_VERSION, score: state.score, swipes: state.moves, top: state.top,
        drops: free.dirs.filter((a) => a === "x").length, seconds: Math.round(free.t),
      });
    } else {
      keepFree(free);
      saveProgress(true);
    }
  } else {
    b.top = Math.max(b.top, state.top);
    putDay(day, dayMoves, { done: state.over, score: state.score, stars: dailyStars(state.score), top: state.top, chain: bestChain });
    if (state.over)
      void sendStats({ mode, rules: DAILY_VERSION, score: state.score, swipes: state.moves, top: state.top, drops: 0, seconds: Math.round(daySeconds) });
  }
}

async function play(r: SwipeResult, dir: Dir) {
  const here = visit;
  busy = true;
  peeks.forEach((el, k) => {
    el.classList.toggle("go", k === dir);
    if (k !== dir) el.hidden = true;
  });
  const before = state;
  const recordTile = progress.best.top;
  state = r.state;
  clockOn();
  if (mode === "free") free.dirs.push(dir);
  else {
    dayMoves.push(dir);
    bestChain = Math.max(bestChain, chainLength(r));
  }
  record();

  // 1. everything slides
  for (const s of r.slides) {
    const el = tiles.get(s.id);
    if (el) place(el, s.to);
  }
  await sleep(SLIDE_MS);
  if (here !== visit) return;
  const chips = (v: number) => tileBits(progress.set, v);
  // 2. pairs that met merge
  for (const m of r.merges) {
    tiles.get(m.gone)?.remove();
    tiles.delete(m.gone);
    const el = tiles.get(m.id)!;
    paint(el, m.v);
    restart(el, "merge");
    const c = center(m.at);
    fx.burst(c.x, c.y, chips(m.v), 7, 0.8);
  }
  if (r.merges.length) {
    mergeSound(Math.min(3, r.merges.length));
    vibrate(10);
  } else slideSound();
  hitRocks(r, 1);
  // 3. chains, link by link, each a step higher
  for (const wave of r.chains) {
    await sleep(60);
    if (here !== visit) return;
    for (const c of wave)
      for (const g of c.gone) {
        const el = tiles.get(g);
        if (!el) continue;
        el.classList.add("pulled");
        place(el, c.at);
      }
    await sleep(110);
    if (here !== visit) return;
    for (const c of wave) {
      for (const g of c.gone) {
        tiles.get(g)?.remove();
        tiles.delete(g);
      }
      const el = tiles.get(c.id)!;
      paint(el, c.v);
      restart(el, "chain");
      const p = center(c.at);
      fx.burst(p.x, p.y, chips(c.v), 12 + 6 * c.link, 1 + 0.2 * c.link);
      float(p.x, p.y, `Chain ×${c.link}`);
    }
    const link = wave[0].link;
    mergeSound(2 + link);
    if (link >= 3) {
      if (!still()) restart(board, "shake");
      vibrate([20, 30, 40]);
    }
    if (link >= 4) drum();
    hitRocks(r, link);
  }
  if (r.won) winGift(r.won, r.chains.at(-1)![0].at);
  // 4. the new tile enters from the edge you swiped away from; then an extra tile, from above
  if (r.spawn.at >= 0) makeTile(r.spawn.id, r.spawn.v, r.spawn.at).classList.add(`enter-from-${OPPOSITE[dir]}`);
  if (r.extra) {
    makeTile(r.extra.id, r.extra.v, r.extra.at).classList.add("enter-from-up", "dropped");
    thud();
  }
  if (r.points) countUp(r.points);
  hud();
  // 5. good news
  if (r.levelUp !== null) {
    sign(`Level ${r.levelUp + 1}`, `New tiles ${levelTiles(state.rules, r.levelUp).map(chip).join("")}`);
    chime();
    vibrate([15, 40, 15]);
  }
  if (mode === "daily" && dailyStars(state.score) > dailyStars(before.score)) {
    sign(stars(dailyStars(state.score), 40), "");
    fanfare();
  } else if (state.top > before.top && state.top >= 6) {
    const p = center(state.cells.findIndex((t) => t?.v === state.top));
    if (state.top > recordTile) {
      float(p.x, p.y, `Your first ${state.top}`);
      fanfare();
      fx.rain([state.top, state.top - 1, state.top - 2].flatMap(chips), 80);
    } else chime();
  }
  if (state.over) return finish(false, 600);
  if (state.rules.waves) {
    const was = phaseAt(state.rules, state.moves).phase, coming = phaseAt(state.rules, state.moves + 1).phase;
    if (coming === "rush" && was !== "rush") {
      drum();
      vibrate(30);
    }
  }
  if (seenCount("first-rock") === 0 && state.cells.some((t) => t && t.v < rockBelow(state.rules, state.moves))) {
    markSeen("first-rock");
    await sleep(1200); // let the level sign finish
    if (here !== visit) return;
    pending = null;
    busy = false;
    return onFirstRock();
  }
  busy = false;
  if (needsGift(state)) return stuck();
  if (!nextPending()) armBeat();
}
function nextPending(): boolean {
  if (!pending) return false;
  const a = pending;
  pending = null;
  return a === "hammer" || a === "bomb" ? tapGift(a) : go(a);
}

// ---- gifts: a hammer (a ×4 chain in a rush) and the bomb (the first ×5 chain) ----
const giftBtn = (g: Gift) => $(`${g}Btn`);
const GIFT_NAME: Record<Gift, string> = { hammer: "Hammer", bomb: "Bomb" };
const GIFT_HOW: Record<Gift, string> = {
  hammer: "Make a ×4 chain in a rush to win a hammer. It breaks every rock.",
  bomb: "Very rare: make a ×5 chain to win the bomb. It clears all but your biggest tile, once per game.",
};
function showGifts() {
  for (const g of GIFTS) {
    const b = giftBtn(g), has = !!state[g];
    b.hidden = mode !== "free";
    b.classList.toggle("has", has);
    b.classList.toggle("now", needsGift(state) && giftWorks(state, g));
    b.classList.toggle("used", g === "bomb" && !has && !!state.bombWon);
    b.querySelector("small")!.textContent = has ? GIFT_NAME[g] : b.classList.contains("used") ? "Used" : `Chain ×${state.rules.gifts?.[g] ?? 0}`;
    b.setAttribute("aria-label", has ? `Use your ${g}` : GIFT_HOW[g]);
  }
}
/** The gift flies from the chain that won it to its button. */
function winGift(g: Gift, at: number) {
  const b = giftBtn(g), to = b.firstElementChild!.getBoundingClientRect(), box = board.getBoundingClientRect(), p = center(at);
  const arrive = () => restart(b, "won");
  if (still()) arrive();
  else {
    const el = document.createElement("div");
    el.className = `flying ${g}`;
    el.innerHTML = icon(g, 27);
    el.style.left = `${box.left + p.x}px`;
    el.style.top = `${box.top + p.y}px`;
    document.body.append(el);
    void el.offsetWidth;
    el.style.left = `${to.left + to.width / 2}px`;
    el.style.top = `${to.top + to.height / 2}px`;
    setTimeout(() => (el.remove(), arrive()), 460);
  }
  vibrate([20, 40, 20]);
  if (g === "bomb") {
    fanfare();
    sign("The bomb!", "×5 is the longest chain there is");
    fx.rain(["#dc3f36", "#ffb52e", "#1b2230"], 90);
  } else chime();
}
/** No swipe is left, but a gift in hand helps: the clock stops and the game waits for the tap. */
function stuck() {
  stopBeat();
  pending = null;
  sign("Stuck!", `Tap your ${GIFTS.filter((g) => giftWorks(state, g)).join(" or your ")}`);
  thud();
  vibrate([30, 40, 30]);
}
function tapGift(g: Gift): boolean {
  if (!playing() || mode !== "free" || finished()) return false;
  if (!state[g]) {
    $("coach").textContent = g === "bomb" && state.bombWon ? "One bomb per game, and you have used it." : GIFT_HOW[g];
    return false;
  }
  if (busy) {
    pending = g;
    return false;
  }
  const r = useGift(state, g);
  if (!r) {
    $("coach").textContent = "No rocks to break right now. Keep it for later.";
    return false;
  }
  stopBeat();
  void giveGift(g, r);
  return true;
}
async function giveGift(g: Gift, r: GiftResult) {
  const here = visit;
  busy = true;
  state = r.state;
  free.dirs.push(g);
  clockOn();
  record();
  showGifts();
  peeks.forEach((el) => (el.hidden = true));
  const tool = document.createElement("div");
  tool.className = `tool ${g}`;
  tool.innerHTML = icon(g);
  if (!still()) {
    board.append(tool);
    if (g === "bomb") [0, 150, 300, 420, 510].forEach((t) => setTimeout(tick, t));
    await sleep(g === "bomb" ? 600 : 400);
    tool.remove();
    if (here !== visit) return;
    restart(board, "shake");
  }
  vibrate(g === "bomb" ? [60, 30, 90] : 40);
  drum();
  crack();
  for (const { id, at } of r.gone) {
    const el = tiles.get(id), p = center(at);
    fx.burst(p.x, p.y, g === "bomb" ? ["#dc3f36", "#ffb52e", "#fff3d6"] : ROCK_BITS, g === "bomb" ? 16 : 20, g === "bomb" ? 1.8 : 1.3);
    if (!el) continue;
    el.classList.add("broken");
    setTimeout(() => el.remove(), 220);
    tiles.delete(id);
  }
  await sleep(260);
  if (here !== visit) return;
  if (r.spawn) {
    makeTile(r.spawn.id, r.spawn.v, r.spawn.at).classList.add("enter-from-up", "dropped");
    thud();
  }
  hud();
  if (state.over) return finish(false, 600);
  busy = false;
  if (needsGift(state)) return stuck();
  if (!nextPending()) armBeat(500);
}

async function finish(noRoom: boolean, wait: number) {
  const here = visit;
  busy = true;
  stopBeat();
  if (noRoom) record();
  updatePeeks();
  const e: Ending = {
    mode, state, noRoom, day,
    level: levelAt(state.rules, state.moves) + 1,
    seconds: Math.round(mode === "free" ? free.t : daySeconds),
    newBest: mode === "free" && !trial && state.score > free.b && state.score > 0,
  };
  thud();
  await sleep(wait || 300);
  if (here !== visit) return;
  setMood("off");
  if (e.newBest) fanfare();
  onEnd(e);
}

// ---- things that appear over the board ----
/** Shows which tiles are rocks, and how many hits each still needs. */
function markRocks() {
  const rock = rockBelow(state.rules, state.moves);
  for (const t of state.cells) {
    const el = t && tiles.get(t.id);
    if (!el) continue;
    if (t.v < rock) showRock(el, t.v);
    else el.classList.remove("stone");
  }
}
function showRock(el: HTMLElement, hits: number) {
  el.classList.add("stone");
  el.dataset.hits = String(hits);
  el.textContent = String(hits);
}
/** The hits one round of merges gives to the rocks beside them: link 1 = the plain merges, 2 and up = that chain link. */
function hitRocks(r: SwipeResult, link: number) {
  for (const h of r.rockHits) {
    const el = h.link === link && tiles.get(h.id);
    if (!el) continue;
    const p = center(h.at);
    if (h.left) {
      showRock(el, h.left);
      restart(el, "hit");
      fx.burst(p.x, p.y, ROCK_BITS, 6, 0.6);
    } else {
      el.classList.add("broken");
      fx.burst(p.x, p.y, ROCK_BITS, 18, 1.1);
      setTimeout(() => el.remove(), 220);
      tiles.delete(h.id);
    }
    crack();
    vibrate(h.left ? 8 : 16);
  }
}
const ROCK_BITS = ["#7a8494", "#5d6675", "#b4bcc9"];
/** A band across the board, gone in a second; it never blocks a swipe. */
function sign(title: string, sub: string) {
  board.querySelector(".sign")?.remove();
  const el = document.createElement("div");
  el.className = "sign";
  el.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ""}`;
  board.append(el);
  setTimeout(() => el.remove(), 1400);
}
function countUp(points: number) {
  $("scoreBox").querySelector(".plus")?.remove();
  const plus = document.createElement("span");
  plus.className = "plus";
  plus.textContent = `+${fmt(points)}`;
  $("scoreBox").append(plus);
  setTimeout(() => plus.remove(), 800);
}
function float(x: number, y: number, text: string) {
  const el = document.createElement("span");
  el.className = "float";
  el.textContent = text;
  const w = board.clientWidth;
  el.style.left = `${Math.min(w - 60, Math.max(60, x))}px`;
  el.style.top = `${y}px`;
  board.append(el);
  setTimeout(() => el.remove(), 900);
}

// ---- input: arrow keys or WASD, and swipes anywhere on the game screen ----
function go(dir: Dir): boolean {
  if (finished()) return false;
  if (busy) {
    if (!needsGift(state)) pending = dir; // remember one swipe, so fast players never lose one
    return false;
  }
  const r = swipe(state, dir);
  if (!r) {
    if (!still()) restart(board, "nudge");
    aim(null);
    return false;
  }
  stopBeat();
  void play(r, dir);
  return true;
}
const KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right" };
let start: { x: number; y: number; id: number } | null = null;
const FAR = 26; // px a finger has to travel to count as a swipe
export function setupInput() {
  for (const g of GIFTS) giftBtn(g).addEventListener("click", () => tapGift(g));
  addEventListener("keydown", (e) => {
    if (playing() && !e.repeat && (e.code === "KeyH" || e.code === "KeyB") && !e.ctrlKey && !e.metaKey) return void tapGift(e.code === "KeyH" ? "hammer" : "bomb");
    const d = KEYS[e.code];
    if (!d || !playing() || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) go(d);
  });
  addEventListener("pointerdown", (e) => {
    if (!playing() || !e.isPrimary || (e.target as HTMLElement).closest("button, a")) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  // a swipe counts as soon as the finger has gone far enough, without waiting for it to lift: that matters in a rush
  addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id || !playing()) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    const far = Math.max(Math.abs(dx), Math.abs(dy));
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
    if (far >= FAR) {
      start = null;
      go(d);
    } else if (!busy) aim(far > 9 ? d : null);
  });
  const stop = () => {
    start = null;
    if (!$("game").hidden && !busy) aim(null);
  };
  addEventListener("pointerup", stop);
  addEventListener("pointercancel", stop);
  document.addEventListener("visibilitychange", () => {
    if ($("game").hidden) return;
    if (document.hidden) {
      stopBeat();
      setMood("off");
    } else if (playing() && !busy) {
      hud();
      armBeat(1200);
    }
  });
}
/** After the tile set changes. */
export function repaint() {
  if ($("game").hidden) return;
  drawBoard();
  hud();
}
export const currentMode = () => mode;
export const currentDay = () => day;
export const isOver = () => state.over;
// for the browser tests
Object.assign(window, { cg: { state: () => state, can: (d: Dir) => canSwipe(state, d), busy: () => busy } });
