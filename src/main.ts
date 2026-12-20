/**
 * Chain Grid: Swipe & Chain, the main game (index.html) since Dec 17, when Loai picked it over tap-to-place.
 * Screens: Home (Play, Daily, how to play, sound) → game. Two modes share the board:
 *  - free: endless play until no swipe moves anything; best score kept.
 *  - daily: the day's game (same for everyone), DAILY_SWIPES swipes, three star lines, one counted try.
 * Both runs are saved as their list of swipes and rebuilt by replaying (the engine is deterministic).
 */
import "./styles.css";
import { randomSeed } from "./engine/rng";
import { beatAt, canSwipe, DIRS, drop, dropSpot, floorAt, FREE_RULES_VERSION, levelAt, levelTiles, phaseAt, type Phase, newSwipeGame, swipe, type Dir, type SwipeResult, type SwipeState } from "./engine/swipe";
import {
  DAILY_SWIPES,
  TIER_NAMES,
  chainLength,
  dailyDone,
  dailyLines,
  dailyNumber,
  dailyStars,
  dayStreak,
  replayDaily,
  shareSwipeDaily,
  swipesLeft,
  tierFor,
} from "./engine/swipe-daily";
import { tileColor, tileSolid } from "./ui/tiles";
import { blip, boom, chime, fanfare, Particles, setMuted, sleep, thud, tick, vibrate } from "./ui/effects";
import { setMood, setMusicEnabled, type Mood } from "./ui/music";
import { icon } from "./ui/icons";
import { track } from "./ui/analytics";
import { dailyRun, flush, leaderboard, onlineReady, savedNickname, setNickname, submit, type Board, type Run } from "./online";

const $ = (id: string) => document.getElementById(id)!;
const board = $("swBoard");
const fx = new Particles($("swFx") as HTMLCanvasElement);
const SLIDE_MS = 110;
const fmt = (n: number) => n.toLocaleString("en-US");

// ---- saved data ----
function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: kept for this visit only */
  }
}
type Best = { score: number; top: number; games: number };
/** A free game is its seed plus what happened, in order: swipes, and "x" for a tile that dropped on the beat. */
type FreeRun = { seed: number; dirs: (Dir | "x")[]; v?: number };
type DailyRecord = { dirs: Dir[]; done: boolean; score: number; stars: number; top: number; bestChain: number };
let best = load<Best>("cg-swipe-best", { score: 0, top: 0, games: 0 });
let freeRun = load<FreeRun>("cg-swipe-free", { seed: 0, dirs: [] });
const daily = load<Record<string, DailyRecord>>("cg-swipe-daily", {});
let muted = load<{ on: boolean }>("cg-swipe-muted", { on: false }).on;

// ---- state ----
type Mode = "free" | "daily";
let mode: Mode = "free";
let state: SwipeState;
let busy = false;
let pending: Dir | null = null;
const tiles = new Map<number, HTMLDivElement>();
// the Daily being played (fixed when it starts, so a run that crosses midnight stays on its day)
let dDate = new Date();
let dNum = 0;
let dLines: [number, number, number] = [0, 0, 0];
let dBestChain = 1;
const linesCache = new Map<number, [number, number, number]>();
const linesFor = (date: Date) => {
  const k = dailyNumber(date);
  if (!linesCache.has(k)) linesCache.set(k, dailyLines(date));
  return linesCache.get(k)!;
};

// ---- layout: positions as % of the board, so it scales with the screen ----
const N = () => state.rules.size;
const GAP = 2.6;
const cellPct = () => (100 - GAP * (N() + 1)) / N();
function place(el: HTMLElement, at: number) {
  const n = N(), c = cellPct();
  el.style.left = `${GAP + (at % n) * (c + GAP)}%`;
  el.style.top = `${GAP + Math.floor(at / n) * (c + GAP)}%`;
  el.style.width = el.style.height = `${c}%`;
}
function center(at: number) {
  const r = board.getBoundingClientRect();
  const n = N(), c = cellPct();
  const x = ((GAP + (at % n) * (c + GAP) + c / 2) / 100) * r.width;
  const y = ((GAP + Math.floor(at / n) * (c + GAP) + c / 2) / 100) * r.height;
  return { x, y, px: r.left + x, py: r.top + y };
}
function paint(el: HTMLElement, v: number) {
  el.textContent = String(v);
  el.style.background = tileColor(v);
  el.dataset.v = String(v);
}
function makeTile(id: number, v: number, at: number): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "swtile";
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
const chip = (v: number, cls = "") => `<span class="swchip ${cls}" style="background:${tileColor(v)}">${v}</span>`;
const starsText = (n: number) => `<span class="swstars">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;

function drawBoard() {
  tiles.forEach((el) => el.remove());
  tiles.clear();
  board.querySelectorAll(".swwell").forEach((w) => w.remove());
  for (let i = 0; i < N() * N(); i++) {
    const w = document.createElement("div");
    w.className = "swwell";
    place(w, i);
    board.prepend(w);
  }
  state.cells.forEach((t, at) => t && makeTile(t.id, t.v, at));
}

// ---- where the next tile will enter: a small copy peeks in beside that square, one for each way you can swipe ----
const OPPOSITE: Record<Dir, Dir> = { left: "right", right: "left", up: "down", down: "up" };
const peeks = new Map<Dir, HTMLDivElement>();
const finished = () => state.over || (mode === "daily" && dailyDone(state));
function updatePeeks() {
  const n = N(), c = cellPct();
  for (const d of DIRS) {
    let el = peeks.get(d);
    if (!el) {
      el = document.createElement("div");
      el.className = `swpeek from-${OPPOSITE[d]}`;
      el.setAttribute("aria-hidden", "true");
      board.append(el);
      peeks.set(d, el);
    }
    el.classList.remove("go");
    const r = finished() ? null : swipe(state, d);
    if (!r || r.spawn.at < 0) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    paint(el, state.next);
    const at = r.spawn.at, row = Math.floor(at / n), col = at % n;
    const mid = (k: number) => GAP + k * (c + GAP) + c / 2;
    // the edge the tile comes in from is the one you swipe away from
    if (d === "left") Object.assign(el.style, { left: "100%", top: `${mid(row)}%` });
    else if (d === "right") Object.assign(el.style, { left: "0%", top: `${mid(row)}%` });
    else if (d === "up") Object.assign(el.style, { left: `${mid(col)}%`, top: "100%" });
    else Object.assign(el.style, { left: `${mid(col)}%`, top: "0%" });
  }
  aim(null);
}
/** While dragging: light up the peek for that direction, fade the others. */
function aim(d: Dir | null) {
  peeks.forEach((el, k) => {
    el.classList.toggle("aim", d === k);
    el.classList.toggle("dim", d !== null && d !== k);
  });
}

// ---- HUD ----
function hud() {
  $("swScore").textContent = fmt(state.score);
  const nx = $("swNext");
  paint(nx, state.next);
  restart(nx, "pop");
  updatePeeks();
  markStones();
  if (mode === "free") {
    $("swRightLabel").textContent = "Best";
    $("swBest").textContent = fmt(Math.max(best.score, state.score));
    $("swRightBox").classList.remove("low");
    $("swBar").hidden = true;
    const step = levelAt(state.rules, state.moves);
    const record = Math.max(best.top, state.top);
    const ph = phaseAt(state.rules, state.moves + 1);
    const sw = (k: number) => `${k} swipe${k === 1 ? "" : "s"}`;
    const phase =
      ph.phase === "calm"
        ? `<span class="swpill calm"><b>Calm</b> · build-up in ${ph.left}</span>`
        : ph.phase === "build"
          ? `<span class="swpill build"><b>Build-up</b> · rush in ${ph.left}</span>`
          : ph.phase === "rush"
            ? `<span class="swpill rush"><b>RUSH ×${state.rules.waves!.rushPoints}</b> · ${ph.left} left</span>`
            : `<span class="swpill breather"><b>Breather</b> · ${sw(ph.left)}</span>`;
    const goal = $("swGoal");
    goal.classList.remove("center");
    goal.innerHTML = `${phase}<span class="swstat">Level ${step + 1} · best ${chip(record)}</span>`;
    board.classList.toggle("rush", ph.phase === "rush");
    board.classList.toggle("build", ph.phase === "build");
    musicFor(ph.phase);
  } else {
    board.classList.remove("rush", "build");
    musicFor("calm");
    const left = swipesLeft(state);
    $("swRightLabel").textContent = "Swipes left";
    $("swBest").textContent = String(left);
    $("swRightBox").classList.toggle("low", left <= 5);
    drawBar();
    const stars = dailyStars(state.score, dLines);
    $("swGoal").classList.add("center");
    $("swGoal").innerHTML =
      stars === 3
        ? `${starsText(3)} All three stars! Keep going for a bigger score.`
        : `Daily #${dNum} · ${starsText(stars)} next star at <b>${fmt(dLines[stars])}</b>`;
  }
}

let quietBar = false; // no star sound when a saved run is rebuilt
/** The Daily score bar: fills toward the 3-star line, with a star at each line. */
function drawBar() {
  const bar = $("swBar");
  bar.hidden = false;
  if (!bar.querySelector(".swmark")) {
    for (let i = 0; i < 3; i++) {
      const m = document.createElement("span");
      m.className = "swmark";
      bar.append(m);
    }
  }
  const top = dLines[2];
  ($("swFill") as HTMLElement).style.width = `${Math.min(100, (100 * state.score) / top)}%`;
  bar.querySelectorAll<HTMLElement>(".swmark").forEach((m, i) => {
    m.style.left = `${(100 * dLines[i]) / top}%`;
    m.innerHTML = `★<small>${fmt(dLines[i])}</small>`;
    const lit = state.score >= dLines[i];
    if (lit && !m.classList.contains("lit")) {
      m.classList.add("lit");
      if (!quietBar) {
        restart(m, "pop");
        chime();
      }
    } else if (!lit) m.classList.remove("lit");
  });
}

const HELP_RULES = $("swHelp").innerHTML;

// ---- the beat (waves): in the build-up and the rush, wait too long and the next tile drops in at the top ----
let beatTimer = 0;
let tickTimer = 0;
let musicMood: Mood = "calm";
function musicFor(phase: Phase) {
  musicMood = phase === "rush" ? "fever" : phase;
  setMood(muted ? "off" : musicMood);
}
function stopBeat() {
  clearTimeout(beatTimer);
  clearTimeout(tickTimer);
  beatTimer = tickTimer = 0;
  const fill = $("swBeatFill");
  fill.style.transition = "none";
  fill.style.width = "100%";
  $("swBeat").hidden = true;
  board.querySelector(".swdropmark")?.remove();
}
/** Starts the beat for the coming swipe, if this part of the wave has one. `grace` adds time (after a pause). */
function armBeat(grace = 0) {
  stopBeat();
  if (mode !== "free" || finished() || !playing()) return;
  // one drop per swipe: after a tile dropped, the beat waits for your next swipe
  if (state.dropped) return;
  const ms = beatAt(state.rules, state.moves + 1);
  if (ms === null) return;
  const total = ms + grace;
  // the bar drains over the beat
  const bar = $("swBeat"), fill = $("swBeatFill");
  bar.hidden = false;
  bar.classList.toggle("rush", phaseAt(state.rules, state.moves + 1).phase === "rush");
  fill.style.transition = "none";
  fill.style.width = "100%";
  void fill.offsetWidth;
  fill.style.transition = `width ${total}ms linear`;
  fill.style.width = "0%";
  // where the tile would drop
  const at = dropSpot(state);
  if (at >= 0) {
    const mark = document.createElement("div");
    mark.className = "swdropmark";
    mark.setAttribute("aria-hidden", "true");
    place(mark, at);
    mark.style.animationDuration = `${total}ms`;
    board.append(mark);
  }
  if (total > 500) tickTimer = window.setTimeout(() => tick(true), total - 350);
  beatTimer = window.setTimeout(onBeat, total);
}
async function onBeat() {
  beatTimer = 0;
  if (!playing() || mode !== "free" || finished()) return;
  if (busy) {
    beatTimer = window.setTimeout(onBeat, 60);
    return;
  }
  if (state.dropped) return;
  const d = drop(state);
  if (!d) {
    state = { ...state, over: true };
    return gameOver();
  }
  busy = true;
  stopBeat();
  state = d.state;
  freeRun.dirs.push("x");
  save("cg-swipe-free", freeRun);
  const el = makeTile(d.spawn.id, d.spawn.v, d.spawn.at);
  el.classList.add("enter-from-up", "dropped");
  setTimeout(() => el.classList.remove("dropped"), 700);
  thud();
  vibrate(8);
  hud();
  await sleep(140);
  if (state.over) return gameOver();
  busy = false;
  if (pending) {
    const p = pending;
    pending = null;
    return go(p);
  }
  // no new beat until the next swipe (at most one drop per swipe)
}
// Leaving the tab pauses the beat; coming back gives a moment before it runs again.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopBeat();
  else if (playing() && !busy) armBeat(1200);
});

/** A big word across the board when the wave changes (Build-up, RUSH, Breather). */
function phaseBanner(phase: Phase) {
  const words: Record<Phase, [string, string]> = {
    calm: ["Calm", "Take your time"],
    build: ["Build-up!", "The beat starts: swipe before the bar runs out"],
    rush: [`RUSH ×${state.rules.waves?.rushPoints ?? 2}!`, "Fast beat, double points"],
    breather: ["Breather", "The clock stops"],
  };
  const [title, sub] = words[phase];
  const el = document.createElement("div");
  el.className = `swphasebanner ${phase}`;
  el.innerHTML = `<b>${title}</b><span>${sub}</span>`;
  board.append(el);
  setTimeout(() => el.remove(), 1300);
}

// ---- starting a run ----
function showGame() {
  $("swHome").hidden = true;
  $("swGame").hidden = false;
  $("swOver").hidden = true;
  $("swRestart").hidden = mode === "daily"; // the Daily is one try
  // First games: the rules. Then, in the free game, the trick 2048 players use.
  const help = $("swHelp");
  if (mode === "free" && best.games >= 1 && best.games <= 5) {
    help.innerHTML = "<b>Tip:</b> keep your biggest tile in one corner, with the next biggest beside it in a line. Bigger numbers come much easier.";
    help.hidden = false;
  } else {
    help.innerHTML = HELP_RULES;
    help.hidden = mode === "free" ? best.games >= 1 : Object.keys(daily).length > 1;
  }
  busy = false;
  pending = null;
  drawBoard();
  quietBar = true;
  hud();
  quietBar = false;
  armBeat(800);
}

function playFree(fresh = false) {
  mode = "free";
  // a game saved under older rules would replay differently, so it starts over
  if (fresh || !freeRun.seed || freeRun.v !== FREE_RULES_VERSION) freeRun = { seed: randomSeed() >>> 0 || 1, dirs: [], v: FREE_RULES_VERSION };
  state = newSwipeGame(freeRun.seed);
  for (let i = 0; i < freeRun.dirs.length; i++) {
    const d = freeRun.dirs[i];
    const r = d === "x" ? drop(state) : swipe(state, d);
    if (!r) {
      freeRun.dirs.length = i;
      break;
    }
    state = r.state;
  }
  if (state.over) {
    freeRun = { seed: randomSeed() >>> 0 || 1, dirs: [], v: FREE_RULES_VERSION };
    state = newSwipeGame(freeRun.seed);
  }
  save("cg-swipe-free", freeRun);
  track({ name: "game_start", mode: "free" });
  showGame();
}

const todayKey = () => String(dailyNumber(new Date()));

function playDaily() {
  mode = "daily";
  dDate = new Date();
  dNum = dailyNumber(dDate);
  dLines = linesFor(dDate);
  const rec = daily[String(dNum)] ?? { dirs: [], done: false, score: 0, stars: 0, top: 0, bestChain: 1 };
  daily[String(dNum)] = rec;
  const r = replayDaily(dDate, rec.dirs);
  state = r.state;
  dBestChain = r.bestChain;
  track({ name: "daily_start", day: dNum, resumed: rec.dirs.length > 0 });
  showGame();
  if (rec.done || dailyDone(state)) return dailyEnd(false);
}

// ---- playing a swipe ----
async function play(r: SwipeResult, dir: Dir) {
  busy = true;
  peeks.forEach((el, k) => {
    el.classList.toggle("go", k === dir);
    if (k !== dir) el.hidden = true;
  });
  const before = state.top;
  state = r.state;
  if (mode === "free") {
    freeRun.dirs.push(dir);
    save("cg-swipe-free", freeRun);
  } else {
    dBestChain = Math.max(dBestChain, chainLength(r));
    const rec = daily[String(dNum)];
    rec.dirs.push(dir);
    Object.assign(rec, { score: state.score, top: state.top, bestChain: dBestChain, stars: dailyStars(state.score, dLines) });
    save("cg-swipe-daily", daily);
  }
  // 1. everything slides
  for (const s of r.slides) {
    const el = tiles.get(s.id);
    if (el) place(el, s.to);
  }
  await sleep(SLIDE_MS);
  // 2. pairs that collided merge
  for (const m of r.merges) {
    tiles.get(m.gone)?.remove();
    tiles.delete(m.gone);
    const el = tiles.get(m.id)!;
    paint(el, m.v);
    restart(el, "merge");
    const c = center(m.at);
    fx.burst(c.x, c.y, tileSolid(m.v), 8, 0.8);
  }
  if (r.merges.length) {
    blip(Math.min(4, r.merges.length));
    vibrate(10);
  }
  // 3. chain reactions, wave by wave, louder each link
  for (const wave of r.chains) {
    await sleep(70);
    for (const c of wave)
      for (const g of c.gone) {
        const el = tiles.get(g);
        if (el) {
          el.classList.add("pulled");
          place(el, c.at);
        }
      }
    await sleep(120);
    for (const c of wave) {
      for (const g of c.gone) {
        tiles.get(g)?.remove();
        tiles.delete(g);
      }
      const el = tiles.get(c.id)!;
      paint(el, c.v);
      restart(el, "chain");
      const p = center(c.at);
      fx.burst(p.x, p.y, tileSolid(c.v), 14 + 6 * c.link, 1 + 0.25 * c.link);
      floatText(p.x, p.y, `Chain ×${c.link}`, c.link >= 3);
    }
    const link = wave[0].link;
    blip(2 + link);
    if (link >= 3) {
      restart(board, "shake");
      vibrate([20, 30, 40]);
    }
    if (link >= 4) boom();
  }
  // 3b. stones next to a merge break; on a level-up the banner shows the new tiles
  if (r.cleared.length) {
    await sleep(40);
    for (const c of r.cleared) {
      const el = tiles.get(c.id);
      if (!el) continue;
      el.classList.add("popaway");
      const p = center(c.at);
      fx.burst(p.x, p.y, "#9a8aa6", 12, 0.9);
      setTimeout(() => el.remove(), 320);
      tiles.delete(c.id);
    }
    thud();
    vibrate(12);
    await sleep(200);
  }
  if (r.levelUp !== null) {
    markStones();
    const stones = r.state.cells.filter((t) => t && t.v < floorAt(state.rules, state.moves)).length;
    levelBanner(r.levelUp, stones);
    fanfare();
    vibrate([15, 40, 15]);
    await sleep(stones ? 500 : 250);
  }
  // 4. the new tile enters from the edge you swiped away from
  if (r.spawn.at >= 0) {
    const el = makeTile(r.spawn.id, r.spawn.v, r.spawn.at);
    el.classList.add(`enter-from-${OPPOSITE[dir]}`);
  } else thud();
  if (r.points) countUp(r.points);
  hud();
  if (state.top > before && state.top >= 5) {
    const p = center(r.state.cells.findIndex((t) => t?.v === state.top));
    if (state.top > best.top) {
      // a personal record: the biggest tile you have ever made
      best = { ...best, top: state.top };
      save("cg-swipe-best", best);
      floatText(p.x, p.y - 30, `New record: ${state.top}!`, true);
      fanfare();
      fx.confetti(120 + state.top * 15);
      hud();
    } else {
      floatText(p.x, p.y - 30, `New: ${state.top}!`, true);
      chime();
      fx.confetti(40 + state.top * 10);
    }
  }
  if (mode === "daily" && dailyDone(state)) return dailyEnd(true);
  if (state.over) return gameOver();
  if (mode === "free" && state.rules.waves) {
    const was = phaseAt(state.rules, state.moves).phase, coming = phaseAt(state.rules, state.moves + 1).phase;
    if (was !== coming && coming !== "breather") phaseBanner(coming); // the breather has the level banner
    if (coming === "rush" && was !== "rush") boom();
  }
  busy = false;
  if (pending) {
    const d = pending;
    pending = null;
    go(d);
  } else armBeat();
}

/** "Level 2!" across the board, with the tiles that come from now on, and a word about stones if there are any. */
function levelBanner(step: number, stones: number) {
  const el = document.createElement("div");
  el.className = "swlevelup";
  el.innerHTML =
    `<b>Level ${step + 1}!</b><span>New tiles ${levelTiles(state.rules, step).map((v) => chip(v)).join(" ")}</span>` +
    (stones ? `<small>Smaller tiles left are now stones.<br>Merge right next to a stone to break it.</small>` : "");
  board.append(el);
  setTimeout(() => el.remove(), stones ? 2600 : 1500);
}

/** Tiles below the lowest value in force are stones: they look grey and cracked (two equal stones can still merge). */
function markStones() {
  const floor = floorAt(state.rules, state.moves);
  state.cells.forEach((t) => {
    if (t) tiles.get(t.id)?.classList.toggle("stone", t.v < floor);
  });
}

function countUp(points: number) {
  const el = $("swScore");
  const plus = document.createElement("span");
  plus.className = "swplus";
  plus.textContent = `+${points}`;
  el.parentElement!.append(plus);
  setTimeout(() => plus.remove(), 800);
}

function floatText(x: number, y: number, text: string, big: boolean) {
  const el = document.createElement("span");
  el.className = big ? "swfloat big" : "swfloat";
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  board.append(el);
  setTimeout(() => el.remove(), 900);
}

// ---- cards (game over, Daily intro and result, how to play) ----
type Btn = { label: string; primary?: boolean; id?: string; onClick: (b: HTMLButtonElement) => void };
function card(title: string, body: string, buttons: Btn[]) {
  stopBeat();
  $("swOverTitle").textContent = title;
  $("swOverBody").innerHTML = body;
  const box = $("swOverBtns");
  box.replaceChildren();
  for (const b of buttons) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = b.primary ? "swplay" : "swsec";
    el.textContent = b.label;
    if (b.id) el.id = b.id;
    el.addEventListener("click", () => b.onClick(el));
    box.append(el);
  }
  $("swOver").hidden = false;
  (box.querySelector(".swplay") as HTMLElement | null)?.focus();
}
const closeCard = () => {
  $("swOver").hidden = true;
  if (playing() && !busy) armBeat(800);
};

async function gameOver() {
  stopBeat();
  best = { score: Math.max(best.score, state.score), top: Math.max(best.top, state.top), games: best.games + 1 };
  save("cg-swipe-best", best);
  track({ name: "game_over", mode: "free", score: state.score, swipes: state.moves, top: state.top, level: levelAt(state.rules, state.moves) + 1 });
  freeRun = { seed: 0, dirs: [], v: FREE_RULES_VERSION };
  save("cg-swipe-free", freeRun);
  await sleep(500);
  const newBest = state.score >= best.score && state.score > 0;
  if (newBest) fanfare();
  else thud();
  const lvl = levelAt(state.rules, state.moves) + 1;
  card(
    newBest ? "New best score!" : "No more moves",
    `<p>Score <b>${fmt(state.score)}</b> · level ${lvl} · biggest tile ${chip(state.top)}</p>
     <p class="swfine">${state.moves} swipes · your record tile ${chip(best.top)}${best.games <= 5 ? "<br>Tip: keep your biggest tile in one corner." : ""}</p>`,
    [
    { label: "Play again", primary: true, onClick: () => playFree(true) },
    { label: "Home", onClick: () => goHome() },
    ],
  );
  busy = false;
}

function untilTomorrow(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.round((next.getTime() - now.getTime()) / 60000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}
const streakNow = () =>
  dayStreak(
    Object.entries(daily)
      .filter(([, r]) => r.done)
      .map(([k]) => Number(k)),
    Number(todayKey()),
  );

function dailyIntro() {
  const date = new Date();
  const num = dailyNumber(date);
  const rec = daily[String(num)];
  if (rec?.done) return playDaily(); // shows the result
  const lines = linesFor(date);
  const day = date.toLocaleDateString("en-US", { weekday: "long" });
  const left = rec?.dirs.length ? DAILY_SWIPES - rec.dirs.length : 0;
  card(
    `Daily #${num}`,
    `<p class="swsub">${day} · ${TIER_NAMES[tierFor(date)]}</p>
     <p>You get <b>${DAILY_SWIPES} swipes</b>. Score as much as you can.<br>Chains multiply your points!</p>
     <ul class="swlines">${lines.map((l, i) => `<li>${starsText(i + 1)}<b>${fmt(l)}</b></li>`).join("")}</ul>
     <p class="swfine">Same tiles for everyone today. One try.</p>`,
    [
      { label: left > 0 ? `Continue (${left} swipes left)` : "Start", primary: true, onClick: () => playDaily() },
      { label: "Back", onClick: () => closeCard() },
    ],
  );
}

async function dailyEnd(justFinished: boolean) {
  const rec = daily[String(dNum)];
  const stars = dailyStars(state.score, dLines);
  if (!rec.done) {
    Object.assign(rec, { done: true, score: state.score, stars, top: state.top, bestChain: dBestChain });
    save("cg-swipe-daily", daily);
    best = { ...best, top: Math.max(best.top, state.top) };
    save("cg-swipe-best", best);
    track({ name: "daily_done", day: dNum, score: state.score, stars, top: state.top, bestChain: dBestChain });
  }
  lastFinished = dailyRun(dNum, rec.dirs);
  void submit(lastFinished);
  if (justFinished) {
    await sleep(500);
    if (stars >= 2) fanfare();
    else chime();
    if (stars === 3) fx.confetti(160);
  }
  const streak = streakNow();
  const text = shareSwipeDaily(
    { number: dNum, score: rec.score, stars: rec.stars, top: rec.top, bestChain: rec.bestChain },
    { dayStreak: streak, url: location.origin + location.pathname },
  );
  const titles = ["Daily done", "Daily done!", "Nice Daily!", "Perfect Daily!"];
  card(
    state.over && state.moves < DAILY_SWIPES ? "Out of moves" : titles[rec.stars],
    `<p class="swbigstars">${starsText(rec.stars)}</p>
     <p><b class="swbig">${fmt(rec.score)}</b> points</p>
     <p>Biggest tile ${chip(rec.top)}${rec.bestChain > 1 ? ` · best chain ×${rec.bestChain}` : ""}${streak > 1 ? ` · 🔥 ${streak} days in a row` : ""}</p>
     <textarea class="swsharetext" id="swShareText" readonly hidden>${text}</textarea>
     <p class="swfine">Next Daily in ${untilTomorrow()}</p>`,
    [
      { label: "Share result", primary: true, onClick: (b) => void share(text, b) },
      ...boardButton("daily"),
      { label: "Play the free game", onClick: () => playFree() },
      { label: "Home", onClick: () => goHome() },
    ],
  );
  busy = false;
}

async function share(text: string, b: HTMLButtonElement) {
  track({ name: "share_clicked", mode: "daily" });
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ text });
      return;
    } catch {
      /* cancelled: fall back to copying */
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    b.textContent = "Copied! Paste it in a group chat";
  } catch {
    $("swShareText").hidden = false;
    b.textContent = "Copy the text above";
  }
}

function howTo() {
  const pill = (c: string, t: string) => `<span style="background:${c}">${t}</span>`;
  card(
    "How to play",
    `<div class="swhow2">
       <div class="row"><div class="pic">${chip(2)} <span>→</span> ${chip(2)}</div><div><b>Swipe</b> to slide every tile as far as it goes.</div></div>
       <div class="row"><div class="pic">${chip(2)}+${chip(2)}→${chip(3)}</div><div>Equal numbers that meet <b>merge</b> into the next number.</div></div>
       <div class="row"><div class="pic">${chip(3)}${chip(3)}${chip(3)}</div><div>A fresh merge touching an equal number merges again: a <b>chain</b>. Each link scores more.</div></div>
       <div class="row"><div class="pic">${chip(1)}<span>▸</span></div><div>The <b>next tile</b> peeks in at the edge where it will enter.</div></div>
       <h3>Free game</h3>
       <div class="row"><div class="pills">${pill("#2fb38a", "Calm")}${pill("#e0a400", "Build-up")}${pill("#ff4f8b", "RUSH ×2")}${pill("#6c9cff", "Breather")}</div><div>Waves. In the build-up and the rush a <b>beat</b> runs: too slow and one tile drops in where the dashed square shows. Each rush is a bit faster.</div></div>
       <div class="row"><div class="pic"><span class="swchip stone">1</span></div><div>Each breather, new tiles step up, with no top level. Smaller tiles left become <b>stones</b>: merge right next to one to break it.</div></div>
       <div class="row"><div class="pic">${chip(7)}${chip(6)}</div><div><b>Tip:</b> keep your biggest tile in a corner, the next biggest beside it.</div></div>
     </div>
     <p class="swfine">Fair dealer: tiles come from a shuffled bag that always holds the same tiles. Nothing is aimed at you.</p>`,
    [{ label: "Got it", primary: true, onClick: () => closeCard() }],
  );
}

// ---- online: nickname and leaderboards ----
let lastFinished: Run | null = null; // the run just finished, sent once the player picks a nickname
let boardsBack: (() => void) | null = null; // where "Back" goes from the leaderboards

/** Sends finished Dailies the server doesn't have yet (e.g. played before picking a nickname). Today's and yesterday's
 * only: older ones are closed in every time zone. */
async function sendFinishedDailies() {
  if (!onlineReady || !savedNickname()) return;
  const today = dailyNumber(new Date());
  for (const day of [today - 1, today]) {
    const rec = daily[String(day)];
    if (rec?.done && rec.dirs.length) await submit(dailyRun(day, rec.dirs));
  }
}

/** A result card's leaderboard button: "Leaderboard" once you have a nickname, "Join the leaderboard" before. */
function boardButton(tab: Board): Btn[] {
  if (!onlineReady) return [];
  const back = $("swHome").hidden ? null : goHome;
  return [{ label: savedNickname() ? "Leaderboard" : "Join the leaderboard", onClick: () => showBoards(tab, back) }];
}

function askNickname(then: () => void, back: () => void) {
  const current = savedNickname() ?? "";
  card(
    current ? "Change your nickname" : "Pick a nickname",
    `<p>It shows next to your scores on the leaderboards. 3 to 16 letters or numbers.</p>
     <input class="swinput" id="swNick" maxlength="16" autocomplete="nickname" spellcheck="false" placeholder="Your nickname">
     <p class="swerr" id="swNickErr" hidden></p>
     <p class="swfine">Everyone can see your nickname and scores. Nothing else about you is shared, and no email is needed.</p>`,
    [
      {
        label: "Save",
        primary: true,
        onClick: async (b) => {
          const input = $("swNick") as HTMLInputElement;
          b.disabled = true;
          b.textContent = "Saving…";
          try {
            await setNickname(input.value);
            if (lastFinished) await submit(lastFinished);
            await sendFinishedDailies();
            then();
          } catch (e) {
            $("swNickErr").textContent = (e as Error).message;
            $("swNickErr").hidden = false;
            b.disabled = false;
            b.textContent = "Save";
          }
        },
      },
      { label: "Back", onClick: back },
    ],
  );
  const input = $("swNick") as HTMLInputElement;
  input.value = current;
  input.focus();
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") ($("swOverBtns").querySelector(".swplay") as HTMLButtonElement).click();
  });
}

const BOARD_TABS: [Board, string][] = [["daily", "Today"], ["week", "This week"], ["all", "All time"]];
async function showBoards(tab: Board, back: (() => void) | null = boardsBack) {
  boardsBack = back;
  const leave = () => (boardsBack ? boardsBack() : closeCard());
  const nick = savedNickname();
  card(
    "Leaderboards",
    `<div class="swtabs" role="tablist">${BOARD_TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}">${label}</button>`).join("")}</div>
     <p class="swfine" id="swBoardNote"></p>
     <ol class="swranks" id="swRanks"><li class="swloading">Loading…</li></ol>
     <p class="swfine">${nick ? "You play as <b id=\"swMe\"></b>." : "Pick a nickname to put your Daily scores here."} Scores are checked by replaying every swipe.</p>`,
    [
      nick
        ? { label: "Change nickname", onClick: () => askNickname(() => showBoards(tab), () => showBoards(tab)) }
        : { label: "Pick a nickname", primary: true, onClick: () => askNickname(() => showBoards(tab), () => showBoards(tab)) },
      { label: "Back", onClick: leave },
    ],
  );
  if (nick) $("swMe").textContent = nick;
  $("swOverBody").querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => b.addEventListener("click", () => showBoards(b.dataset.tab as Board)));
  const today = dailyNumber(new Date());
  $("swBoardNote").textContent =
    tab === "daily"
      ? `Daily #${today}: everyone plays the same game, first try counts.`
      : tab === "week"
        ? "This week's Dailies (Monday to Sunday), added up. Play every day to climb."
        : "Every Daily you've played, added up.";
  const list = $("swRanks");
  try {
    if (nick) await sendFinishedDailies().then(flush);
    const rows = await leaderboard(tab, today);
    if ($("swRanks") !== list) return; // the player moved on
    list.replaceChildren();
    if (!rows.length) {
      const li = document.createElement("li");
      li.className = "swloading";
      li.textContent = tab === "daily" ? "Nobody has finished today's Daily yet. Be the first!" : "No Dailies played yet. Be the first!";
      list.append(li);
    }
    for (const r of rows) {
      const li = document.createElement("li");
      if (r.is_me) li.className = "me";
      const rank = document.createElement("span");
      rank.className = "swrank";
      rank.textContent = `#${r.rank}`;
      const name = document.createElement("span");
      name.className = "swname";
      name.textContent = r.nickname; // players' text: never as HTML
      const score = document.createElement("span");
      score.className = "swpts";
      score.textContent = fmt(r.score);
      li.append(rank, name);
      const extra = document.createElement("span");
      if (tab === "daily") {
        extra.className = "swstars";
        extra.textContent = "★".repeat(Number(r.stars));
      } else {
        extra.className = "swplayed";
        extra.textContent = `${r.played} ${Number(r.played) === 1 ? "Daily" : "Dailies"}`;
      }
      li.append(extra, score);
      list.append(li);
    }
  } catch (e) {
    if ($("swRanks") !== list) return;
    list.replaceChildren();
    const li = document.createElement("li");
    li.className = "swloading";
    li.textContent = (e as Error).message;
    list.append(li);
  }
}

// ---- home ----
function goHome() {
  stopBeat();
  musicFor("calm");
  closeCard();
  $("swGame").hidden = true;
  $("swHome").hidden = false;
  const freeOn = freeRun.seed && freeRun.dirs.length > 0 && freeRun.v === FREE_RULES_VERSION;
  $("swPlay").textContent = freeOn ? "Continue" : "Play";
  $("swBestLine").textContent = best.score ? `Best ${fmt(best.score)} · record tile ${best.top}` : "";
  const date = new Date();
  const num = dailyNumber(date);
  const rec = daily[String(num)];
  $("swDIcon").innerHTML = icon("calendar", 34);
  $("swDTitle").textContent = `Daily #${num}`;
  $("swDSub").textContent = rec?.done
    ? `Done · next Daily in ${untilTomorrow()}`
    : `${date.toLocaleDateString("en-US", { weekday: "long" })} · ${TIER_NAMES[tierFor(date)]} · ${DAILY_SWIPES} swipes`;
  $("swDStat").innerHTML = rec?.done
    ? `${starsText(rec.stars)}<small>${fmt(rec.score)} pts</small>`
    : rec?.dirs.length
      ? `<b>Continue</b><small>${DAILY_SWIPES - rec.dirs.length} swipes left</small>`
      : `<b class="new">Play</b>`;
  $("swDaily").classList.toggle("done", !!rec?.done);
  $("swBoards").hidden = !onlineReady;
  const streak = streakNow();
  $("swStreak").hidden = streak < 2;
  $("swStreak").textContent = `🔥 ${streak} days`;
}

function go(dir: Dir) {
  if (finished()) return;
  if (busy) {
    pending = dir; // remember one swipe so fast players never lose input
    return;
  }
  const r = swipe(state, dir);
  if (!r) {
    restart(board, "nudge-" + dir);
    return;
  }
  stopBeat();
  void play(r, dir);
}

// ---- input: arrow keys / WASD, and swipes anywhere on the game screen ----
const playing = () => !$("swGame").hidden && $("swOver").hidden;
const KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
addEventListener("keydown", (e) => {
  const d = KEYS[e.key];
  if (!d || !playing()) return;
  e.preventDefault();
  go(d);
});
let start: { x: number; y: number } | null = null;
addEventListener("pointerdown", (e) => {
  if (!playing() || (e.target as HTMLElement).closest("button, a")) return;
  start = { x: e.clientX, y: e.clientY };
});
addEventListener("pointermove", (e) => {
  if (!start || busy) return;
  const dx = e.clientX - start.x, dy = e.clientY - start.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return aim(null);
  aim(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
});
addEventListener("pointerup", (e) => {
  if (!start) return;
  const dx = e.clientX - start.x, dy = e.clientY - start.y;
  start = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 22 || !playing()) return aim(null);
  go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
});

function setSound(off: boolean) {
  muted = off;
  setMuted(off);
  setMusicEnabled(!off, musicMood);
  save("cg-swipe-muted", { on: off });
  for (const id of ["swMute", "swHomeSound"]) {
    $(id).textContent = off ? "Sound off" : "Sound on";
    $(id).setAttribute("aria-pressed", String(off));
  }
}

$("swPlay").addEventListener("click", () => playFree());
$("swDaily").addEventListener("click", () => dailyIntro());
$("swHow").addEventListener("click", () => howTo());
$("swBoards").addEventListener("click", () => showBoards("daily"));
$("swHomeBtn").addEventListener("click", () => goHome());
$("swRestart").addEventListener("click", () => playFree(true));
$("swMute").addEventListener("click", () => setSound(!muted));
$("swHomeSound").addEventListener("click", () => setSound(!muted));
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("swOver").hidden && !$("swHome").hidden) closeCard(); // intro / how to play on the home screen
});

$("swBoardsIcon").innerHTML = icon("star", 22);
$("swHowIcon").innerHTML = icon("bulb", 22);
setSound(muted);
goHome();
void sendFinishedDailies().then(flush); // send finished runs that waited for a connection or a nickname
// for tests: is any swipe possible?
(window as unknown as { swCanMove: () => boolean }).swCanMove = () => DIRS.some((d) => canSwipe(state, d));
