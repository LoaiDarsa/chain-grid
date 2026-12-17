/**
 * Swipe & Chain prototype page (swipe.html): the "find the fun" test of a new core move (Dec 17).
 * Separate from the main game so both can be played side by side.
 */
import "./swipe.css";
import { randomSeed } from "./engine/rng";
import { canSwipe, DIRS, newSwipeGame, swipe, type Dir, type SwipeResult, type SwipeState } from "./engine/swipe";
import { tileColor } from "./ui/boardview";
import { blip, boom, chime, fanfare, Particles, setMuted, sleep, thud, vibrate } from "./ui/effects";

const $ = (id: string) => document.getElementById(id)!;
const board = $("swBoard");
const fx = new Particles($("swFx") as HTMLCanvasElement);
const BEST_KEY = "cg-swipe-best";
const SLIDE_MS = 110;

type Best = { score: number; top: number; games: number };
const loadBest = (): Best => {
  try {
    return { score: 0, top: 0, games: 0, ...JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") };
  } catch {
    return { score: 0, top: 0, games: 0 };
  }
};
const saveBest = (b: Best) => {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    /* private mode: best is kept for this visit only */
  }
};

let best = loadBest();
let state: SwipeState;
let busy = false;
let pending: Dir | null = null;
const tiles = new Map<number, HTMLDivElement>();
let muted = false;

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

function drawWells() {
  board.querySelectorAll(".swwell").forEach((w) => w.remove());
  for (let i = 0; i < N() * N(); i++) {
    const w = document.createElement("div");
    w.className = "swwell";
    place(w, i);
    board.prepend(w);
  }
}

// ---- where the next tile will enter: a small copy peeks in beside that square, one for each way you can swipe ----
const OPPOSITE: Record<Dir, Dir> = { left: "right", right: "left", up: "down", down: "up" };
const peeks = new Map<Dir, HTMLDivElement>();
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
    const r = state.over ? null : swipe(state, d);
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

function hud() {
  $("swScore").textContent = String(state.score);
  $("swBest").textContent = String(Math.max(best.score, state.score));
  const nx = $("swNext");
  paint(nx, state.next);
  restart(nx, "pop");
  updatePeeks();
  const goal = state.top + 1;
  $("swGoal").innerHTML = `Biggest tile <span class="swchip" style="background:${tileColor(state.top)}">${state.top}</span> · can you make a <span class="swchip goal" style="background:${tileColor(goal)}">${goal}</span>?`;
}

function newGame() {
  tiles.forEach((el) => el.remove());
  tiles.clear();
  state = newSwipeGame(randomSeed());
  drawWells();
  state.cells.forEach((t, at) => t && makeTile(t.id, t.v, at));
  $("swOver").hidden = true;
  $("swHelp").hidden = best.games >= 2;
  busy = false;
  pending = null;
  hud();
}

async function play(r: SwipeResult, dir: Dir) {
  busy = true;
  peeks.forEach((el, k) => {
    el.classList.toggle("go", k === dir);
    if (k !== dir) el.hidden = true;
  });
  const before = state.top;
  state = r.state;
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
    fx.burst(c.x, c.y, tileColor(m.v), 8, 0.8);
  }
  if (r.merges.length) {
    blip(Math.min(4, r.merges.length));
    vibrate(10);
  }
  // 3. chain reactions, wave by wave, louder each link
  for (const wave of r.chains) {
    await sleep(70);
    for (const c of wave) for (const g of c.gone) {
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
      fx.burst(p.x, p.y, tileColor(c.v), 14 + 6 * c.link, 1 + 0.25 * c.link);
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
  // 4. the new tile enters from the edge you swiped away from
  if (r.spawn.at >= 0) {
    const el = makeTile(r.spawn.id, r.spawn.v, r.spawn.at);
    el.classList.add(`enter-from-${OPPOSITE[dir]}`);
  } else thud();
  if (r.points) countUp(r.points);
  hud();
  if (state.top > before && state.top >= 5) {
    const p = center(r.state.cells.findIndex((t) => t?.v === state.top));
    floatText(p.x, p.y - 30, `New: ${state.top}!`, true);
    chime();
    fx.confetti(40 + state.top * 10);
  }
  if (state.over) return gameOver();
  busy = false;
  if (pending) {
    const d = pending;
    pending = null;
    go(d);
  }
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

async function gameOver() {
  best = { score: Math.max(best.score, state.score), top: Math.max(best.top, state.top), games: best.games + 1 };
  saveBest(best);
  await sleep(500);
  const newBest = state.score >= best.score && state.score > 0;
  if (newBest) fanfare();
  else thud();
  $("swOverTitle").textContent = newBest ? "New best score!" : "No more moves";
  $("swOverText").innerHTML = `Score <b>${state.score}</b> · biggest tile <span class="swchip" style="background:${tileColor(state.top)}">${state.top}</span> · ${state.moves} swipes`;
  $("swOver").hidden = false;
  busy = false;
}

function go(dir: Dir) {
  if (state.over) return;
  if (busy) {
    pending = dir; // remember one swipe so fast players never lose input
    return;
  }
  const r = swipe(state, dir);
  if (!r) {
    restart(board, "nudge-" + dir);
    return;
  }
  void play(r, dir);
}

// ---- input: arrow keys / WASD, and swipes anywhere on the page ----
const KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
addEventListener("keydown", (e) => {
  const d = KEYS[e.key];
  if (!d || !$("swOver").hidden) return;
  e.preventDefault();
  go(d);
});
let start: { x: number; y: number } | null = null;
addEventListener("pointerdown", (e) => {
  if ((e.target as HTMLElement).closest("button, a")) return;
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
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 22 || !$("swOver").hidden) return;
  go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
});

$("swRestart").addEventListener("click", () => newGame());
$("swAgain").addEventListener("click", () => newGame());
$("swMute").addEventListener("click", () => {
  muted = !muted;
  setMuted(muted);
  $("swMute").textContent = muted ? "Sound off" : "Sound on";
  $("swMute").setAttribute("aria-pressed", String(muted));
});

newGame();
// for tests: is any swipe possible?
(window as unknown as { swCanMove: () => boolean }).swCanMove = () => DIRS.some((d) => canSwipe(state, d));
