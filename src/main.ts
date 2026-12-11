import "./styles.css";
import { areAdjacent, blastArea, emptyCells, neighbors, ROCK, sizeOf } from "./engine/board";
import { PHASE_LABEL, wavePhases, type Phase } from "./engine/dealer";
import {
  canNova,
  canUndo,
  choosePerk,
  comboMultiplier,
  dailyNumber,
  dailySeed,
  dayStreak,
  FEVER_MULTIPLIER,
  inFever,
  MAX_TOOLS,
  newGame,
  novaPoints,
  phaseOf,
  playMove,
  TOOL_COST,
  undo,
  useBomb,
  useHammer,
  useNova,
  useSwap,
  type GameState,
  type MoveResult,
  type Tool,
} from "./engine/game";
import { PERKS, type PerkId } from "./engine/perks";
import { BUILT_LEVELS, generateLevel, isOpen, journeyProgress, LEVELS_PER_WORLD, stepInWorld, worldAt, worldOf, type World } from "./engine/journey";
import builtLevels from "./engine/levels.json";
import { generatePuzzle, goalText, puzzleHint, puzzleMove, puzzleUndo, starsFor, startPuzzle, tierFor, type Puzzle, type PuzzleState } from "./engine/puzzle";
import { randomSeed } from "./engine/rng";
import { shareDaily, shareEndless, shareLevel } from "./engine/share";
import { PlaceholderAds, type AdProvider } from "./ui/ads";
import { track } from "./ui/analytics";
import { BoardView, paintTile, ROCK_COLOR, tileColor } from "./ui/boardview";
import { banner, blip, boom, bump, chime, clearBanners, crack, drop, fanfare, floatText, heartbeat, Particles, pop, setMuted, shake, sleep, thud, tick, toast, vibrate } from "./ui/effects";
import { GOAL_ICON, icon, PERK_ICON, PHASE_ICON, TOOL_ICON, type IconName } from "./ui/icons";
import { miniBoard, paintMini, type Picture } from "./ui/miniboard";
import { setMood, setMusicEnabled, type Mood } from "./ui/music";
import { load, save } from "./ui/storage";
import { showTutorial } from "./ui/tutorial";

const DANGER_AT = 5;
const COLLECTION_SIZE = 9;
const TUTORIAL_KEY = "tutorial-v6";
const TOOL_NAME: Record<Tool, string> = { hammer: "Hammer", bomb: "Bomb", swap: "Swap" };
const TOOL_HOW: Record<Tool, string> = {
  hammer: "Tap it, then tap a rock or tile to smash it.",
  bomb: "Tap it, then tap a square: everything around it blows up.",
  swap: "Tap it, then tap a tile and a neighbour to trade places.",
};
const TOOL_CHARGE: Record<Tool, string> = { hammer: "smash rocks", bomb: "make chains", swap: "merge tiles" };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $("board");
const consoleEl = $("console");
const toastEl = $("toast");
const bannerEl = $("banner");
const phaseBannerEl = $("pbanner");
const fx = new Particles($<HTMLCanvasElement>("fx"));
const view = new BoardView(boardEl, consoleEl, fx, toastEl);
const ads: AdProvider = new PlaceholderAds($("ad"), $("adCount"));

type Mode = "endless" | "puzzle";
type Aim = Tool | null;
let mode: Mode = "endless";
let state: GameState;
let busy = false;
let aim: Aim = null;
let picked: number | null = null;
/** One tap made during an animation is remembered and played right after it. */
let pendingTap: number | null = null;
let best = load<number>("best", 0);
let bestAtStart = 0;
let celebratedBest = false;
let muted = load<boolean>("muted", false);
let music = load<boolean>("music", true);
let shownScore = 0;
setMuted(muted);
setMusicEnabled(music, "off");

/* ---------- Shared helpers ---------- */

const today = () => new Date();
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const solvedDays = () => load<number[]>("days", []);
const currentDayStreak = () => dayStreak(solvedDays(), dailyNumber(today()));
const bestTileEver = () => Math.max(load<number>("discovered", 3), mode === "endless" ? (state?.topTile ?? 0) : 0);
const firstTime = (key: string) => {
  if (load<boolean>(`seen-${key}`, false)) return false;
  save(`seen-${key}`, true);
  return true;
};

let scoreAnim = 0;
function setScore(to: number) {
  const el = $("score");
  const from = shownScore;
  shownScore = to;
  cancelAnimationFrame(scoreAnim);
  if (from === to || reduced()) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const stepFn = (t: number) => {
    const k = Math.min((t - start) / 350, 1);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
    if (k < 1) scoreAnim = requestAnimationFrame(stepFn);
  };
  scoreAnim = requestAnimationFrame(stepFn);
  bump(el);
}

/** An icon bursts out of `fromEl` and flies into `toEl`. */
async function flyIcon(name: IconName, from: DOMRect, toEl: HTMLElement) {
  const to = toEl.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "fly";
  el.innerHTML = icon(name, 40);
  document.body.append(el);
  const x0 = from.left + from.width / 2 - 20;
  const y0 = from.top + from.height / 2 - 20;
  const x1 = to.left + to.width / 2 - 20;
  const y1 = to.top + to.height / 2 - 20;
  if (!reduced() && el.animate) {
    const anim = el.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${x0}px, ${y0 - 30}px) scale(1.5) rotate(-12deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${x1}px, ${y1}px) scale(.8)`, opacity: 1 },
      ],
      { duration: 700, easing: "cubic-bezier(.45,0,.3,1)" },
    );
    await anim.finished.catch(() => undefined);
  }
  el.remove();
  toEl.classList.remove("gain");
  void toEl.offsetWidth;
  toEl.classList.add("gain");
}

function showOnly(el: HTMLElement | null) {
  for (const id of ["over", "pdone", "perk", "pause", "how", "worldIntro"]) $(id).hidden = $(id) !== el;
}

function setMode(m: Mode) {
  mode = m;
  pendingTap = null;
  const endless = m === "endless";
  $("pace").hidden = !endless;
  $("foot").hidden = !endless;
  $("nowSlot").hidden = !endless;
  $("nextSlot").hidden = !endless;
  $("pgoal").hidden = endless;
  $("queue").hidden = endless;
  $("pfoot").hidden = endless;
  $("combo").hidden = true;
  $("scoreLab").textContent = endless ? "Score" : "Moves";
  $("bestLab").textContent = endless ? "Best" : "Par";
  consoleEl.classList.remove("danger", "fever");
  feverEmbers(false);
  consoleEl.dataset.phase = endless ? "calm" : "puzzle";
  consoleEl.style.setProperty("--heat", "0");
  clearBanners(bannerEl);
  clearBanners(phaseBannerEl);
}

/* =====================================================================
   ENDLESS
   ===================================================================== */

function rockText(p: Phase) {
  if (!p.rockEvery) return "no rocks";
  const what = p.rocksPerDrop > 1 ? `${p.rocksPerDrop} rocks` : "a rock";
  return p.rockEvery === 1 ? `${what} every move` : `${what} every ${p.rockEvery} moves`;
}

function renderTool(tool: Tool) {
  const el = $<HTMLButtonElement>(tool);
  const count = state.tools[tool];
  const full = count >= MAX_TOOLS;
  const charge = full ? 1 : state.charge[tool] / TOOL_COST[tool];
  el.style.setProperty("--c", String(charge));
  el.innerHTML = `${icon(TOOL_ICON[tool], 30)}${count > 0 ? `<b>${count}</b>` : ""}`;
  el.classList.toggle("empty", count === 0);
  el.classList.toggle("ready", count > 0);
  el.disabled = busy || count === 0 || !!state.perkOffer;
  el.setAttribute("aria-pressed", String(aim === tool));
  el.setAttribute(
    "aria-label",
    `${TOOL_NAME[tool]}: ${count} ready. ${full ? "Full." : `Charging ${state.charge[tool]} of ${TOOL_COST[tool]}: ${TOOL_CHARGE[tool]}.`}`,
  );
  el.title = `${TOOL_NAME[tool]} (${count}). Charges when you ${TOOL_CHARGE[tool]}.`;
}

function renderNova() {
  const el = $<HTMLButtonElement>("nova");
  const ready = canNova(state);
  const pct = Math.min(state.nova / state.novaCost, 1);
  $("novaFill").style.width = `${Math.round(pct * 100)}%`;
  el.classList.toggle("ready", ready);
  el.disabled = busy || !ready;
  $("novaLab").innerHTML = ready
    ? `${icon("nova", 26)}SUPERNOVA<small>+${novaPoints(state.board)}</small>`
    : `${icon("nova", 26)}Supernova<small>${Math.round(pct * 100)}%</small>`;
  el.setAttribute("aria-label", ready ? `Supernova ready: clear the whole board for ${novaPoints(state.board)} points` : `Supernova charging: ${Math.round(pct * 100)}%`);
}

function renderEndless() {
  const free = emptyCells(state.board).length;
  const swapMates =
    aim === "swap" && picked !== null
      ? neighbors(picked, sizeOf(state.board)).filter((j) => state.board[j] !== ROCK && state.board[j] !== state.board[picked!])
      : [];
  view.paint(state.board, {
    targets: state.over ? [] : state.rockTargets,
    rockIn: state.rockIn,
    picked: aim === "swap" ? picked : null,
    mates: swapMates,
  });
  paintTile($("cur"), state.current);
  paintTile($("nxt"), state.next);
  setScore(state.score);
  $("best").textContent = String(Math.max(best, state.score));

  // Pace: the phase we're in, how far through it, and the rock countdown.
  const ph = phaseOf(state);
  consoleEl.dataset.phase = ph.name;
  $("phase").innerHTML = `${icon(PHASE_ICON[ph.name], 20)}${PHASE_LABEL[ph.name]} <small>Wave ${ph.wave + 1}</small>`;
  const progress = (state.dealt - 1 - ph.fromDeal) / (ph.toDeal - ph.fromDeal);
  $("phaseBar").style.width = `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%`;
  const rockChip = $("rock");
  rockChip.hidden = state.rockIn === null;
  if (state.rockIn !== null) {
    rockChip.innerHTML = `${icon("rock", 20)}${ph.rocksPerDrop > 1 ? `×${ph.rocksPerDrop} ` : ""}in ${state.rockIn}`;
    rockChip.setAttribute("aria-label", `${ph.rocksPerDrop > 1 ? `${ph.rocksPerDrop} rocks` : "A rock"} lands in ${state.rockIn} moves`);
  }
  rockChip.classList.toggle("hot", state.rockIn !== null && state.rockIn <= 2);

  // Combo: only visible while it's going.
  const combo = $("combo");
  const fever = inFever(state) && !state.over;
  combo.hidden = state.streak < 2;
  if (state.streak >= 2)
    combo.innerHTML = fever
      ? `${icon("flame", 18)}<span class="fw">FEVER </span>×${comboMultiplier(state.streak) * FEVER_MULTIPLIER}`
      : `${icon("flame", 18)}×${comboMultiplier(state.streak)}`;
  combo.classList.toggle("fever", fever);
  consoleEl.classList.toggle("fever", fever);
  consoleEl.style.setProperty("--heat", String(fever ? 1 : Math.min(state.streak / 4, 1)));
  setMood(endlessMood());

  const danger = !state.over && free <= DANGER_AT;
  consoleEl.classList.toggle("danger", danger);
  for (const t of ["hammer", "bomb", "swap"] as Tool[]) renderTool(t);
  renderNova();
  boardEl.classList.toggle("aiming", aim !== null);
  if (aim !== "bomb") clearBlast();

  const lab = $("label");
  lab.classList.toggle("alert", danger);
  lab.textContent = danger
    ? free === 1
      ? "1 square left!"
      : `${free} squares left!`
    : aim === "hammer"
      ? "Tap a rock or tile to smash it"
      : aim === "bomb"
        ? "Tap where the bomb goes"
        : aim === "swap"
          ? picked === null
            ? "Tap a tile to move"
            : "Now tap a neighbour to trade with"
          : "";
}

/** The music follows the game: the wave phase, or Fever on top of everything. */
function endlessMood(): Mood {
  if (state.over || !homeEl.hidden) return "off";
  return inFever(state) ? "fever" : phaseOf(state).name;
}

/** Embers rising from the board while Fever lasts. */
let emberTimer = 0;
function feverEmbers(on: boolean) {
  clearInterval(emberTimer);
  emberTimer = 0;
  if (!on || reduced()) return;
  emberTimer = window.setInterval(() => {
    if (!inFever(state) || state.over) return feverEmbers(false);
    const w = boardEl.getBoundingClientRect();
    fx.burst(40 + Math.random() * w.width, 40 + w.height, Math.random() < 0.5 ? "#ffab52" : "#ff7f6e", 3, 0.6); // cosmetic only
  }, 140);
}

function startEndless(quiet = false) {
  setMode("endless");
  state = newGame(randomSeed());
  busy = false;
  aim = null;
  picked = null;
  bestAtStart = best;
  celebratedBest = false;
  shownScore = 0;
  $("score").textContent = "0";
  showOnly(null);
  view.build(sizeOf(state.board));
  if (!quiet) track({ name: "game_start", mode: "endless" });
  renderEndless();
}

const PHASE_INTRO: Record<Phase["name"], [string, string]> = {
  calm: ["Calm", "No rocks. Set up big merges."],
  build: ["Build-up", "Rocks are coming back."],
  rush: ["RUSH!", "Rocks fall fast. Hold on!"],
  breather: ["Breather", "Rocks stop. Clean up the board."],
};

function announcePhase(ph: Phase) {
  const [title, text] = PHASE_INTRO[ph.name];
  const head = ph.name === "calm" && ph.wave > 0 ? `Wave ${ph.wave + 1}` : title;
  banner(phaseBannerEl, head, ph.name === "calm" && ph.wave > 0 ? "Calm before the next rush." : text, ph.name === "rush" ? 1400 : 1100, icon(PHASE_ICON[ph.name], 30), ph.name === "rush");
  if (ph.name === "rush") {
    heartbeat();
    shake(consoleEl);
    vibrate([30, 50, 30]);
  } else if (ph.name === "breather" || ph.name === "calm") chime();
  track({ name: "phase", wave: ph.wave, phase: ph.name, moves: state.moves });
}

async function place(index: number) {
  if (busy) return;
  const result = playMove(state, index);
  if (!result) return;

  busy = true;
  const { steps, multiplier } = result;
  const shown = state.board.slice();
  shown[index] = result.placedTile;
  state = { ...state, board: shown, current: result.state.current, next: result.state.next };
  renderEndless();
  pop(view.cells[index]);
  blip(0);
  let score = state.score;
  await view.playSteps(shown, steps, {
    multiplier,
    streak: result.state.streak,
    onStep: (st) => setScore((score += Math.round(st.points * multiplier))),
  });
  if (result.state.streak >= 3 && steps.length) toast(toastEl, `Combo ×${comboMultiplier(result.state.streak)}!`, 700);
  const lastMerge = steps.length ? view.cells[steps[steps.length - 1].at].getBoundingClientRect() : null;

  // Second Wind: the board was full, a free Supernova saves the run.
  if (result.secondWind) {
    await novaBlast(shown, 0, "Second Wind!");
  }

  state = result.state;
  if (result.grew) await showGrowth(result);
  else renderEndless();

  // The threat answers back: rocks drop, or the countdown ticks.
  if (result.rocksDropped.length) {
    await sleep(60);
    for (const d of result.rocksDropped) {
      drop(view.cells[d]);
      const p = view.fxAt(d);
      setTimeout(() => fx.burst(p.x, p.y, ROCK_COLOR, 14, 0.8), 300);
    }
    thud();
    shake(consoleEl);
    vibrate(35);
  } else if (state.rockIn !== null && state.rockIn <= 2) {
    tick(state.rockIn === 1);
  }
  if (!state.over && emptyCells(state.board).length <= DANGER_AT) setTimeout(heartbeat, 250);

  if (result.feverStarted) {
    banner(phaseBannerEl, "FEVER!", "Points ×2 while you keep merging", 1300, icon("flame", 30), true);
    flash();
    fx.confetti(50);
    vibrate([20, 30, 20, 30, 60]);
    fanfare();
    track({ name: "fever", moves: state.moves });
  } else if (result.feverEnded !== null) {
    toast(toastEl, `Fever over: +${result.feverEnded}`, 1100);
  }
  feverEmbers(inFever(state));
  if (result.phaseChanged && !result.grew) announcePhase(result.phase);
  for (const t of result.toolsGained) await toolGained(t, lastMerge);
  if (result.novaReady) novaGained();
  celebrateUnlocks();

  if (state.score > best) {
    best = state.score;
    save("best", best);
  }
  track({ name: "move", chain: steps.length, moves: state.moves, streak: state.streak });
  busy = false;
  renderEndless();
  if (state.perkOffer) setTimeout(showPerks, result.grew ? 900 : 0);
  else if (state.over) setTimeout(gameOver, 450);
  else playPendingTap();
}

function playPendingTap() {
  const t = pendingTap;
  pendingTap = null;
  if (t === null || aim || !homeEl.hidden) return;
  if (mode === "endless" && !state.over && !state.perkOffer && state.board[t] === 0) void place(t);
  else if (mode === "puzzle" && pz && !pz.solved && !pz.failed && pz.board[t] === 0) void puzzlePlace(t);
}

async function toolGained(tool: Tool, from: DOMRect | null) {
  const btn = $(tool);
  await flyIcon(TOOL_ICON[tool], from ?? btn.getBoundingClientRect(), btn);
  const r = btn.getBoundingClientRect();
  const w = boardEl.parentElement!.getBoundingClientRect();
  fx.burst(r.left - w.left + r.width / 2 + 40, r.top - w.top + r.height / 2 + 40, "#ffd84d", 24, 1);
  chime();
  if (firstTime(`tool-${tool}`)) banner(bannerEl, `${TOOL_NAME[tool]} ready!`, TOOL_HOW[tool], 2000, icon(TOOL_ICON[tool], 44));
  else toast(toastEl, `${TOOL_NAME[tool]} ready!`, 800);
  track({ name: "tool_ready", tool, moves: state.moves });
}

function novaGained() {
  fanfare();
  if (firstTime("nova")) banner(bannerEl, "Supernova ready!", "Tap it to wipe the whole board. More tiles on the board = more points.", 2400, icon("nova", 44));
  else toast(toastEl, "Supernova ready!", 900);
}

async function showGrowth(result: MoveResult) {
  const grew = result.grew!;
  const kept = new Set(Array.from({ length: grew.from * grew.from }, (_, i) => grew.map(i)));
  view.build(grew.to);
  renderEndless();
  view.growIn(grew.to, kept);
  banner(bannerEl, `The board grows to ${grew.to}×${grew.to}!`, `Wave ${result.phase.wave + 1}. Pick a perk.`, 1500, icon("room", 44));
  fanfare();
  fx.confetti(90);
  vibrate([30, 40, 60]);
  track({ name: "board_grew", size: grew.to, moves: state.moves });
  await sleep(450);
}

function celebrateUnlocks() {
  const discovered = load<number>("discovered", 3);
  if (state.topTile > discovered) {
    save("discovered", state.topTile);
    banner(bannerEl, `New tile: ${state.topTile}!`, `Added to your collection. Can you make a ${state.topTile + 1}?`, 1600, icon("tileUp", 44));
    fanfare();
    fx.confetti(80);
    vibrate([30, 40, 60]);
    track({ name: "tile_unlocked", tile: state.topTile });
    return;
  }
  if (!celebratedBest && bestAtStart > 0 && state.score > bestAtStart) {
    celebratedBest = true;
    toast(toastEl, "New best!", 1100);
    fx.confetti(40);
  }
}

/** Still looking at this Endless game (not the home screen or the puzzle)? */
const inEndless = () => mode === "endless" && homeEl.hidden;

function showPerks() {
  const offer = state.perkOffer;
  if (!offer || !inEndless()) return;
  $("perkSize").textContent = `The board grew to ${sizeOf(state.board)}×${sizeOf(state.board)}`;
  const box = $("perkCards");
  box.replaceChildren(
    ...offer.map((id) => {
      const b = document.createElement("button");
      b.className = "perkcard";
      b.innerHTML = icon(PERK_ICON[id], 48);
      const name = document.createElement("b");
      name.textContent = PERKS[id].name;
      const text = document.createElement("span");
      text.textContent = PERKS[id].text;
      b.append(name, text);
      b.addEventListener("click", () => pickPerk(id, offer));
      return b;
    }),
  );
  showOnly($("perk"));
  (box.firstElementChild as HTMLElement | null)?.focus();
}

function pickPerk(id: PerkId, offer: PerkId[]) {
  const next = choosePerk(state, id);
  if (!next) return;
  state = next;
  showOnly(null);
  banner(phaseBannerEl, PERKS[id].name, "Active for the rest of this game.", 1100, icon(PERK_ICON[id], 30));
  blip(4);
  track({ name: "perk_chosen", perk: id, offered: offer });
  renderEndless();
  if (state.over) setTimeout(gameOver, 300);
}

function gameOver() {
  if (!state.over || !inEndless()) return;
  $("oScore").textContent = String(state.score);
  const ph = phaseOf(state);
  const stats: Array<[string, string | number]> = [
    ["Moves", state.moves],
    ["Top tile", state.topTile],
    ["Best chain", `×${state.longestChain}`],
    ["Rocks smashed", state.rocksSmashed],
    ["Wave", ph.wave + 1],
    ["Supernovas", state.novasUsed],
  ];
  $("oStats").innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const badge = $("oBadge");
  badge.hidden = !celebratedBest;
  badge.textContent = celebratedBest ? "New personal best!" : "";
  $("shareOut").textContent = shareEndless(state, { url: location.origin + location.pathname });
  $("share").textContent = "Copy result to share";
  const canRescue = state.tools.hammer + state.tools.bomb > 0 || canNova(state);
  $("oRescue").hidden = !canRescue;
  $("oRescue").textContent = canNova(state) ? "Fire your Supernova to keep going" : "Use a tool to keep going";
  $("oUndo").hidden = !canUndo(state);
  track({ name: "game_over", mode: "endless", score: state.score, moves: state.moves, topTile: state.topTile, wave: ph.wave + 1, rocksSmashed: state.rocksSmashed });
  renderEndless();
  showOnly($("over"));
  (canRescue ? $("oRescue") : $("again")).focus();
}

/* ---------- Tools ---------- */

function toggleAim(tool: Tool) {
  if (busy || state.tools[tool] <= 0 || state.perkOffer) return;
  aim = aim === tool ? null : tool;
  picked = null;
  renderEndless();
}

function clearBlast() {
  for (const c of view.cells) c.classList.remove("blast");
}

function previewBlast(i: number) {
  clearBlast();
  if (aim !== "bomb") return;
  for (const c of blastArea(i, sizeOf(state.board))) view.cells[c].classList.add("blast");
}

async function useToolAt(index: number) {
  if (aim === "swap") return swapTap(index);
  const tool = aim!;
  const wasOver = state.over;
  const next = tool === "hammer" ? useHammer(state, index) : useBomb(state, index);
  if (!next) {
    toast(toastEl, tool === "hammer" ? "Tap a rock or a tile" : "Nothing to blow up there", 800);
    return;
  }
  busy = true;
  aim = null;
  const area = tool === "hammer" ? [index] : blastArea(index, sizeOf(state.board)).filter((c) => state.board[c] !== 0);
  for (const c of area) {
    view.cells[c].classList.add("smash");
    const p = view.fxAt(c);
    fx.burst(p.x, p.y, state.board[c] === ROCK ? ROCK_COLOR : tileColor(state.board[c]), tool === "bomb" ? 18 : 26, tool === "bomb" ? 1.7 : 1.4);
  }
  if (tool === "bomb") {
    boom();
    flash();
    vibrate([40, 30, 80]);
  } else {
    crack();
    vibrate([20, 30, 40]);
  }
  shake(consoleEl);
  await sleep(tool === "bomb" ? 320 : 260);
  for (const c of area) view.cells[c].classList.remove("smash");
  state = next;
  busy = false;
  track({ name: "tool_used", tool, rescue: wasOver });
  if (wasOver) toast(toastEl, "Saved! Keep going", 1000);
  renderEndless();
}

/** Swap is two taps: pick a tile, then one of its neighbours. */
async function swapTap(index: number) {
  const v = state.board[index];
  if (picked === null) {
    if (v <= 0) {
      toast(toastEl, "Tap a tile first", 700);
      return;
    }
    picked = index;
    blip(1);
    renderEndless();
    return;
  }
  if (index === picked) {
    picked = null;
    renderEndless();
    return;
  }
  const n = sizeOf(state.board);
  if (!areAdjacent(picked, index, n)) {
    if (v > 0) {
      picked = index; // pick a different tile instead
      renderEndless();
    } else toast(toastEl, "Pick a square right next to it", 800);
    return;
  }
  const result = useSwap(state, picked, index);
  if (!result) {
    toast(toastEl, v === ROCK ? "Rocks can't be swapped" : "Nothing would change", 800);
    return;
  }
  busy = true;
  const a = picked;
  aim = null;
  picked = null;
  // Show the trade, then any merges it caused.
  const shown = state.board.slice();
  [shown[a], shown[index]] = [shown[index], shown[a]];
  view.paint(shown);
  pop(view.cells[a]);
  pop(view.cells[index]);
  blip(2);
  let score = state.score;
  await view.playSteps(shown, result.steps, { onStep: (st) => setScore((score += st.points)) });
  state = result.state;
  busy = false;
  track({ name: "tool_used", tool: "swap", rescue: false });
  renderEndless();
}

function flash(cls = "") {
  const f = document.createElement("div");
  f.className = `flash ${cls}`;
  consoleEl.append(f);
  setTimeout(() => f.remove(), 1100);
}

/** The Supernova animation. `points` 0 = free (Second Wind). */
async function novaBlast(board: number[], points: number, title: string) {
  flash("nova");
  boom();
  vibrate([60, 40, 120]);
  shake(consoleEl);
  const wipe = view.wipe(board);
  toast(toastEl, title, 1200);
  await sleep(250);
  fx.confetti(120);
  if (points) {
    const mid = view.center(Math.floor(board.length / 2));
    floatText(consoleEl, mid.x, mid.y, `+${points}`, true);
  }
  await wipe;
  fanfare();
}

async function fireNova() {
  if (busy) return;
  const wasOver = state.over;
  const r = useNova(state);
  if (!r) return;
  busy = true;
  aim = null;
  picked = null;
  const board = state.board.slice();
  await novaBlast(board, r.points, "SUPERNOVA!");
  state = r.state;
  busy = false;
  track({ name: "supernova", points: r.points, moves: state.moves, free: false });
  if (state.score > best) {
    best = state.score;
    save("best", best);
  }
  celebrateUnlocks();
  renderEndless();
  if (wasOver) toast(toastEl, "Saved! Keep going", 1000);
}

async function watchAdThenUndo() {
  if (busy || !canUndo(state)) return;
  busy = true;
  aim = null;
  showOnly(null);
  $("adWhy").textContent = "Your undo unlocks when the countdown ends.";
  const rewarded = await ads.showRewarded();
  busy = false;
  if (rewarded) {
    state = undo(state) ?? state;
    track({ name: "undo_ad_completed" });
    toast(toastEl, "Move undone");
  }
  renderEndless();
}

/* =====================================================================
   PUZZLES: the Daily puzzle and Journey levels share one screen
   ===================================================================== */

interface DailyRecord {
  solved: boolean;
  stars: number;
  moves: number | null;
  attempts: number;
  hint: boolean;
}
/** What the puzzle screen is showing: today's Daily, or a Journey level. */
type PuzzleKind = { kind: "daily" } | { kind: "level"; level: number };
let puzzle: Puzzle | null = null;
let pz: PuzzleState | null = null;
let pzKind: PuzzleKind = { kind: "daily" };
let hintCell: number | null = null;
let usedHint = false;
let levelAttempts = 0;

const dayRecordKey = () => `puzzle-${dailySeed(today())}`;
const dayRecord = (): DailyRecord => load<DailyRecord>(dayRecordKey(), { solved: false, stars: 0, moves: null, attempts: 0, hint: false });
const journeyStars = () => load<number[]>("journey", []);

/** Today's puzzle: built from the date (about a second at most), then cached for the day. */
function todaysPuzzle(): Puzzle {
  const seed = dailySeed(today());
  if (puzzle?.seed === seed) return puzzle;
  const cached = load<{ v: number; puzzle: Puzzle } | null>("puzzle-cache", null);
  if (cached?.v === 2 && cached.puzzle.seed === seed) puzzle = cached.puzzle;
  else {
    puzzle = generatePuzzle(seed, tierFor(today()));
    save("puzzle-cache", { v: 2, puzzle });
  }
  return puzzle;
}

/** A Journey level: shipped pre-built for the first levels, built on the spot after that. */
function levelPuzzle(level: number): Puzzle {
  return level <= BUILT_LEVELS ? (builtLevels as Puzzle[])[level - 1] : generateLevel(level);
}

const TIER_NAME = ["Gentle", "Medium", "Tough"];
const starRow = (n: number, size: number) => [1, 2, 3].map((k) => `<span class="${k <= n ? "" : "off"}">${icon("star", size)}</span>`).join("");

function renderPuzzle() {
  if (!pz) return;
  const p = pz.puzzle;
  view.paint(pz.board, { hint: hintCell });
  $("score").textContent = String(pz.step);
  shownScore = pz.step;
  $("best").textContent = String(p.par);
  // Goals: one line each, ticked when reached.
  $("pgoal").innerHTML =
    p.goals
      .map(
        (g, i) =>
          `<span class="pg ${pz!.done[i] ? "done" : ""}"><span class="gicon">${icon(pz!.done[i] ? "check" : GOAL_ICON[g.kind], 22)}</span><b>${goalText(g)}</b></span>`,
      )
      .join("") + `<span class="pmoves">${p.queue.length - pz.step} tiles left</span>`;
  $("queue").innerHTML = p.queue
    .map((t, k) => `<span class="${k < pz!.step ? "used" : k === pz!.step && !pz!.solved ? "now" : ""}" style="background:${tileColor(t)}">${t}</span>`)
    .join("");
  ($("pUndo") as HTMLButtonElement).disabled = busy || !pz.history.length || pz.solved;
  ($("pRestart") as HTMLButtonElement).disabled = busy || !pz.history.length;
  ($("pHint") as HTMLButtonElement).disabled = busy || pz.solved || pz.failed;
  const lab = $("label");
  lab.classList.toggle("alert", pz.failed);
  const where = pzKind.kind === "level" ? `Level ${pzKind.level}` : TIER_NAME[p.tier];
  lab.textContent = pz.failed
    ? pz.board.includes(0)
      ? "Out of tiles. Undo or restart to try again."
      : "Board full. Undo or restart to try again."
    : pz.solved
      ? "Solved!"
      : `${where} · solve it in ${p.par} moves for 3 stars`;
}

function startPuzzleMode(resume = true) {
  setMode("puzzle");
  setMood("puzzle");
  showOnly(null);
  busy = false;
  aim = null;
  const p = pzKind.kind === "daily" ? todaysPuzzle() : levelPuzzle(pzKind.level);
  if (!resume || !pz || pz.puzzle !== p) {
    pz = startPuzzle(p);
    hintCell = null;
    usedHint = false;
    if (pzKind.kind === "daily") {
      const rec = dayRecord();
      save(dayRecordKey(), { ...rec, attempts: rec.attempts + 1 });
      track({ name: "puzzle_start", day: dailyNumber(today()), attempt: rec.attempts + 1 });
    } else {
      levelAttempts++;
      track({ name: "level_start", level: pzKind.level, attempt: levelAttempts });
    }
  }
  view.build(Math.sqrt(p.board.length));
  renderPuzzle();
}

async function puzzlePlace(index: number) {
  if (busy || !pz) return;
  const r = puzzleMove(pz, index);
  if (!r) return;
  busy = true;
  hintCell = null;
  const shown = pz.board.slice();
  shown[index] = pz.puzzle.queue[pz.step];
  view.paint(shown);
  pop(view.cells[index]);
  blip(0);
  await view.playSteps(shown, r.steps);
  pz = r.state;
  busy = false;
  renderPuzzle();
  // A goal ticked off (when there's more than one): a little reward on the way.
  if (r.reached.length && !pz.solved) {
    chime();
    toast(toastEl, "Goal done! One more", 900);
  }
  if (!pz.solved && !pz.failed) playPendingTap();
  if (pz.solved) await puzzleSolved();
  else if (pz.failed) {
    thud();
    shake(consoleEl);
    toast(toastEl, pz.board.includes(0) ? "Out of tiles" : "Board full", 900);
    if (pzKind.kind === "daily") track({ name: "puzzle_failed", day: dailyNumber(today()), attempt: dayRecord().attempts });
    else track({ name: "level_failed", level: pzKind.level, attempt: levelAttempts });
  }
}

async function puzzleSolved() {
  const p = pz!.puzzle;
  const moves = pz!.step;
  const stars = starsFor(p.par, moves);
  fanfare();
  fx.confetti(140);
  vibrate([30, 40, 80]);
  if (pzKind.kind === "level") return levelSolved(pzKind.level, stars, moves, p.par);

  const prev = dayRecord();
  const better = !prev.solved || stars > prev.stars || (stars === prev.stars && moves < (prev.moves ?? Infinity));
  const rec: DailyRecord = better ? { solved: true, stars, moves, attempts: prev.attempts, hint: usedHint } : prev;
  save(dayRecordKey(), rec);
  const n = dailyNumber(today());
  const days = solvedDays();
  if (!days.includes(n)) save("days", [...days, n].slice(-120));
  track({ name: "puzzle_solved", day: n, moves, par: p.par, attempts: rec.attempts, hint: usedHint });
  await sleep(700);

  const streak = currentDayStreak();
  $("pdTitle").textContent = stars === 3 ? "Perfect!" : "Solved!";
  $("pdStars").innerHTML = starRow(stars, 52);
  $("pdSub").textContent = `${moves} moves · par ${p.par} · ${rec.attempts <= 1 ? "first try" : `try ${rec.attempts}`}${usedHint ? " · used a hint" : ""}`;
  $("pdBadge").textContent = streak > 1 ? `${streak} days in a row! New puzzle in ${untilTomorrow()}` : `New puzzle in ${untilTomorrow()}`;
  $("pdShareOut").textContent = shareDaily(
    { goals: p.goals, par: p.par, moves: rec.moves, stars: rec.stars, attempts: rec.attempts, usedHint: rec.hint },
    today(),
    { url: location.origin + location.pathname, dayStreak: streak },
  );
  $("pdShare").textContent = "Copy result to share";
  $("pdNext").hidden = true;
  $("pdRetry").textContent = stars < 3 ? "Try for 3 stars" : "Play it again";
  $("pdEndless").textContent = "Play Endless";
  showOnly($("pdone"));
  $("pdShare").focus();
}

async function levelSolved(level: number, stars: number, moves: number, par: number) {
  const all = journeyStars();
  const before = all[level - 1] ?? 0;
  all[level - 1] = Math.max(before, stars);
  save("journey", all);
  const total = journeyProgress(all).total;
  const worldDone = stepInWorld(level) === LEVELS_PER_WORLD - 1 && before === 0;
  track({ name: "level_complete", level, stars, moves, par, attempts: levelAttempts, hint: usedHint });
  if (worldDone) track({ name: "world_complete", world: worldOf(level).index + 1 });
  await sleep(700);

  $("pdTitle").textContent = worldDone ? `${worldOf(level).name} complete!` : stars === 3 ? `Level ${level}: perfect!` : `Level ${level} done!`;
  $("pdStars").innerHTML = starRow(stars, 52);
  $("pdSub").textContent = `${moves} moves · par ${par}${stars > before && before ? " · new best!" : ""}${usedHint ? " · used a hint" : ""}`;
  $("pdBadge").textContent = worldDone ? `New world unlocked: ${worldOf(level + 1).name}` : `${total} stars on your Journey`;
  $("pdShareOut").textContent = shareLevel(level, worldOf(level).name, stars, moves, par, { url: location.origin + location.pathname, totalStars: total });
  $("pdShare").textContent = "Copy result to share";
  $("pdNext").hidden = false;
  $("pdNext").textContent = `Next: level ${level + 1}`;
  $("pdRetry").textContent = stars < 3 ? "Replay for 3 stars" : "Play it again";
  $("pdEndless").textContent = "Journey map";
  showOnly($("pdone"));
  if (worldDone) {
    fx.confetti(160);
    fanfare();
  }
  $("pdNext").focus();
}

function puzzleBack() {
  if (busy || !pz) return;
  const back = puzzleUndo(pz);
  if (!back) return;
  pz = back;
  hintCell = null;
  blip(1);
  renderPuzzle();
}

function puzzleRestart() {
  if (busy) return;
  startPuzzleMode(false);
  blip(2);
}

async function puzzleHintAd() {
  if (busy || !pz || pz.solved || pz.failed) return;
  busy = true;
  renderPuzzle();
  $("adWhy").textContent = "Your hint unlocks when the countdown ends.";
  const rewarded = await ads.showRewarded();
  busy = false;
  if (!rewarded || !pz) return renderPuzzle();
  track({ name: "hint_ad_completed" });
  const h = puzzleHint(pz);
  usedHint = true;
  if (h === null) {
    toast(toastEl, "No solution from here. Undo a move", 1400);
    hintCell = null;
  } else {
    hintCell = h;
    toast(toastEl, "Place your tile on the glowing square", 1200);
  }
  renderPuzzle();
}

/* =====================================================================
   JOURNEY MAP
   ===================================================================== */

const mapEl = $("map");

/** Open a level; the first level of a world starts with that world's intro card. */
function openLevel(level: number) {
  if (!isOpen(journeyStars(), level)) return;
  hideHome();
  mapEl.hidden = true;
  pzKind = { kind: "level", level };
  levelAttempts = 0;
  pz = null;
  startPuzzleMode(false);
  if (stepInWorld(level) === 0 && !(journeyStars()[level - 1] > 0)) showWorldIntro(worldOf(level));
}

function showWorldIntro(world: World) {
  $("wiIcon").innerHTML = icon(world.icon, 64);
  $("wiStep").textContent = `World ${world.index + 1}`;
  $("wiTitle").textContent = world.name;
  $("wiText").textContent = world.intro;
  showOnly($("worldIntro"));
  $("wiGo").focus();
}

function renderMap() {
  const stars = journeyStars();
  const { total, next } = journeyProgress(stars);
  $("mapStars").innerHTML = `${icon("star", 22)}${total}`;
  // Show every world up to the one you're in, plus the next one (locked) as a teaser.
  const lastWorld = Math.floor((next - 1) / LEVELS_PER_WORLD) + 1;
  const parts: string[] = [];
  for (let w = 0; w <= lastWorld; w++) {
    const world = worldAt(w);
    const first = w * LEVELS_PER_WORLD + 1;
    const worldStars = Array.from({ length: LEVELS_PER_WORLD }, (_, k) => stars[first - 1 + k] ?? 0).reduce((a, b) => a + b, 0);
    const nodes = Array.from({ length: LEVELS_PER_WORLD }, (_, k) => {
      const L = first + k;
      const st = stars[L - 1] ?? 0;
      const open = isOpen(stars, L);
      const cls = st ? "done" : open ? "now" : "locked";
      const x = Math.round(50 + 30 * Math.sin(k * 0.95 + w));
      return `<button class="lnode ${cls}" data-level="${L}" style="--x:${x}%" ${open ? "" : "disabled"} aria-label="Level ${L}${st ? `, ${st} stars` : open ? ", play" : ", locked"}">
        <span class="lnum">${open ? L : icon("lock", 22)}</span>${st ? `<span class="lstars">${starRow(st, 14)}</span>` : ""}</button>`;
    }).join("");
    parts.push(`<section class="world" style="--wc:${world.color}">
      <header class="whead">${icon(world.icon, 34)}<div><small>World ${w + 1}</small><b>${world.name}</b></div><span>${icon("star", 16)}${worldStars}/${LEVELS_PER_WORLD * 3}</span></header>
      <div class="path">${nodes}</div></section>`);
  }
  $("mapWorlds").innerHTML = parts.join("");
  drawPaths();
}

/** Dotted road between level nodes, drawn behind them. */
function drawPaths() {
  for (const path of mapEl.querySelectorAll<HTMLElement>(".path")) {
    const nodes = [...path.querySelectorAll<HTMLElement>(".lnode")];
    const box = path.getBoundingClientRect();
    const pts = nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return `${(r.left - box.left + r.width / 2).toFixed(1)},${(r.top - box.top + r.height / 2).toFixed(1)}`;
    });
    path.querySelector(".road")?.remove();
    path.insertAdjacentHTML("afterbegin", `<svg class="road" aria-hidden="true"><polyline points="${pts.join(" ")}"/></svg>`);
  }
}

function showMap() {
  hideHome();
  showOnly(null);
  setMood("off");
  mapEl.hidden = false;
  renderMap();
  // Scroll the current level into view.
  const current = mapEl.querySelector<HTMLElement>(".lnode.now") ?? mapEl.querySelector<HTMLElement>(".lnode.done:last-of-type");
  current?.scrollIntoView({ block: "center" });
  current?.focus({ preventScroll: true });
}

/* =====================================================================
   PAUSE MENU, GUIDE, SCHEDULE
   ===================================================================== */

const GUIDE: Array<[IconName, string, string]> = [
  ["rock", "Rock", "Blocks a square. Merge right next to it to smash it."],
  ["warn", "Ghost rock", "A rock lands here soon. The badge counts the moves left."],
  ["flame", "Combo", "Merge on moves in a row for up to ×3 points."],
  ["hammer", "Hammer", "Smash one rock or tile. Charges when you smash rocks."],
  ["bomb", "Bomb", "Blow up a 3×3 area. Charges when you make chains."],
  ["swap", "Swap", "Trade two neighbouring squares. Charges when you merge."],
  ["nova", "Supernova", "Wipe the whole board for points. Charges from merges, chains and Combos; costs more each time."],
  ["flame", "Fever", "Merge 3 moves in a row: points ×2 until a move without a merge."],
  ["leaf", "Calm and Breather", "Quiet phases with no rocks."],
  ["bolt", "Rush", "Rocks fall fast. Survive it."],
];
$("guide").innerHTML = GUIDE.map(([ic, name, text]) => `<li>${icon(ic, 32)}<b>${name}</b><span>${text}</span></li>`).join("");

function renderSchedule() {
  const now = mode === "endless" && state ? phaseOf(state) : null;
  let from = 0;
  const rows: string[] = [];
  for (let w = 0; w < 5; w++) {
    const ps = wavePhases(w, from);
    from = ps[3].toDeal;
    const rush = ps[2];
    rows.push(
      `<div class="${now?.wave === w ? "now" : ""}"><b>Wave ${w + 1}</b><small>${ps[0].boardSize}×${ps[0].boardSize} · Rush: ${rockText(rush)}</small><span>${rush.odds
        .map(([t, c]) => `<em style="background:${tileColor(t)}">${t}: ${Math.round(c * 100)}%</em>`)
        .join("")}</span></div>`,
    );
  }
  $("sched").innerHTML =
    `<p>The dealer only looks at how many tiles have been dealt. Never at your board, score, tools or ads. Rocks land on the first empty square around the edge, going clockwise; they never aim at your tiles.</p>` +
    rows.join("") +
    `<p>Tile odds during each Rush (the hardest part of a wave). Waves keep getting harder after wave 5.</p>`;
}

function openPause() {
  if (busy) return;
  aim = null;
  picked = null;
  const endless = mode === "endless";
  $("perkList").innerHTML = endless ? state.perks.map((p) => `<span>${icon(PERK_ICON[p], 22)}${PERKS[p].name}</span>`).join("") : "";
  $("restart").textContent = endless ? "New game" : "Restart puzzle";
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
  $("music").textContent = music ? "Music on" : "Music off";
  $("pauseHome").textContent = mode === "puzzle" && pzKind.kind === "level" ? "Journey map" : "Home";
  renderSchedule();
  showOnly($("pause"));
  $("resume").focus();
}

function resume() {
  showOnly(null);
  if (mode === "endless") {
    renderEndless();
    if (state.perkOffer) showPerks();
  } else renderPuzzle();
}

function openTutorial() {
  showTutorial(
    $("how"),
    { step: $("howStep"), title: $("howTitle"), demo: $("howDemo"), text: $("howText"), next: $<HTMLButtonElement>("howNext") },
    () => {
      save(TUTORIAL_KEY, true);
      track({ name: "tutorial_done" });
    },
  );
}

function toggleMute() {
  muted = !muted;
  setMuted(muted);
  save("muted", muted);
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
  renderHome();
}

function toggleMusic() {
  music = !music;
  save("music", music);
  setMusicEnabled(music, homeEl.hidden && mapEl.hidden ? (mode === "endless" ? endlessMood() : "puzzle") : "off");
  for (const id of ["music", "homeMusic"]) {
    $(id).textContent = music ? "Music on" : "Music off";
    $(id).setAttribute("aria-pressed", String(!music));
  }
}

async function copyShare(textId: string, button: HTMLElement) {
  track({ name: "share_clicked", mode });
  try {
    await navigator.clipboard.writeText($(textId).textContent ?? "");
    button.textContent = "Copied. Paste it in a group chat";
  } catch {
    button.textContent = "Select the text above to copy it";
  }
}

/* =====================================================================
   HOME
   ===================================================================== */

const homeEl = $("home");
const HERO_FRAMES: Array<[Picture, number, [number, number]?]> = [
  [[".2.", "1.1", ".2."], 1100],
  [[".2.", "111", ".2."], 450, [1, 1]],
  [[".2.", ".2.", ".2."], 450, [1, 1]],
  [["...", ".3.", "..."], 1300, [1, 1]],
  [["#..", "...", "..."], 700, [0, 0]],
  [["#..", "22.", "..."], 900],
  [["#..", "222", "..."], 450, [1, 2]],
  [["...", "..3", "..."], 1300, [1, 2]],
];
const hero = miniBoard(HERO_FRAMES[0][0]);
$("hero").append(hero);
let heroTimer = 0;
function runHero(k = 0) {
  clearTimeout(heroTimer);
  if (homeEl.hidden) return;
  if (reduced()) {
    paintMini(hero, HERO_FRAMES[3][0]);
    return;
  }
  const [pic, ms, popAt] = HERO_FRAMES[k];
  paintMini(hero, pic, popAt);
  heroTimer = window.setTimeout(() => runHero((k + 1) % HERO_FRAMES.length), ms);
}

function untilTomorrow(): string {
  const now = today();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.round((next.getTime() - now.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${mins % 60}m` : `${mins}m`;
}

function renderCollection() {
  const top = Math.min(bestTileEver(), COLLECTION_SIZE);
  $("collection").innerHTML = Array.from({ length: COLLECTION_SIZE }, (_, k) => {
    const v = k + 1;
    return v <= top
      ? `<span style="background:${tileColor(v)}" title="You've made a ${v}">${v}</span>`
      : `<span class="locked" title="Make a ${v} to unlock">${icon("lock", 20)}</span>`;
  }).join("");
}

function renderHome() {
  const endlessInProgress = !!state && !state.over && state.moves > 0;
  const jstars = journeyStars();
  const { total, next } = journeyProgress(jstars);
  const firstVisit = best === 0 && !solvedDays().length && !endlessInProgress && !dayRecord().attempts && next === 1;

  // Journey: the main button.
  const jp = $("playJourney");
  const world = worldOf(next);
  jp.innerHTML = firstVisit ? "Play" : `Journey · Level ${next}<small>${world.name} · ${icon("star", 14)} ${total} stars</small>`;
  const play = $("playEndless");
  play.hidden = firstVisit;
  play.innerHTML = endlessInProgress
    ? `${icon("bolt", 22)}<span>Continue Endless<small>${state.score} points</small></span>`
    : `${icon("bolt", 22)}<span>Endless<small>${best ? `Best ${best}` : "Survive the rock waves"}</small></span>`;

  // Daily puzzle card.
  const daily = $("playDaily");
  daily.hidden = firstVisit;
  const n = dailyNumber(today());
  $("dIcon").innerHTML = icon("calendar", 26);
  $("dTitle").textContent = `Daily puzzle #${n}`;
  const rec = dayRecord();
  $("dStars").innerHTML = rec.solved ? starRow(rec.stars, 20) : "";
  if (puzzle?.seed === dailySeed(today())) {
    $("dGoal").innerHTML = `${icon(GOAL_ICON[puzzle.goals[0].kind], 20)}${goalText(puzzle.goals[0])} · ${TIER_NAME[puzzle.tier]}`;
  } else $("dGoal").textContent = "Building today's puzzle…";
  const inProgress = pz && pzKind.kind === "daily" && pz.puzzle.seed === dailySeed(today()) && pz.history.length > 0 && !pz.solved;
  $("dCta").textContent = rec.solved
    ? `Solved in ${rec.moves} · next puzzle in ${untilTomorrow()}`
    : inProgress
      ? "Continue →"
      : "Same puzzle for everyone today. Solve it →";

  const streak = currentDayStreak();
  const tiles = Math.min(bestTileEver(), COLLECTION_SIZE);
  $("homeStats").innerHTML = firstVisit
    ? ""
    : [
        [icon("star", 21), String(total), "Journey stars"],
        [icon("flame", 21), String(streak), streak === 1 ? "Day solved" : "Days in a row"],
        [icon("tileUp", 21), `${tiles}/${COLLECTION_SIZE}`, "Tiles"],
      ]
        .map(([ic, val, lab]) => `<div class="stat"><b>${ic}${val}</b><small>${lab}</small></div>`)
        .join("");
  if (firstVisit) $("collection").innerHTML = "";
  else renderCollection();
  $("homeSound").textContent = muted ? "Sound off" : "Sound on";
  $("homeSound").setAttribute("aria-pressed", String(muted));
  $("homeMusic").textContent = music ? "Music on" : "Music off";
  $("homeMusic").setAttribute("aria-pressed", String(!music));
}

let homeClock = 0;
function showHome() {
  showOnly(null);
  aim = null;
  picked = null;
  mapEl.hidden = true;
  homeEl.hidden = false;
  setMood("off");
  feverEmbers(false);
  renderHome();
  runHero();
  clearInterval(homeClock);
  homeClock = window.setInterval(renderHome, 30_000);
  $("playJourney").focus();
  // Build today's puzzle after the home screen has painted.
  if (puzzle?.seed !== dailySeed(today())) {
    setTimeout(() => {
      todaysPuzzle();
      renderHome();
    }, 60);
  }
}

function hideHome() {
  homeEl.hidden = true;
  clearTimeout(heroTimer);
  clearInterval(homeClock);
}

function playEndlessFromHome() {
  const inProgress = !!state && !state.over && state.moves > 0;
  hideHome();
  mapEl.hidden = true;
  if (inProgress && mode !== "endless") {
    setMode("endless");
    view.build(sizeOf(state.board));
  }
  if (!inProgress) startEndless();
  else {
    renderEndless();
    if (state.perkOffer) showPerks();
  }
  if (!load<boolean>(TUTORIAL_KEY, false)) openTutorial();
}

function playDailyFromHome() {
  hideHome();
  if (pzKind.kind !== "daily") pz = null;
  pzKind = { kind: "daily" };
  startPuzzleMode(true);
}

/** First visit: straight into level 1. Afterwards the map, so progress is visible. */
function playJourneyFromHome() {
  const { next } = journeyProgress(journeyStars());
  if (next === 1) openLevel(1);
  else showMap();
}

/* =====================================================================
   EVENTS
   ===================================================================== */

boardEl.addEventListener("click", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (busy && !aim) {
    pendingTap = i;
    return;
  }
  if (mode === "puzzle") return void puzzlePlace(i);
  if (aim) useToolAt(i);
  else place(i);
});
boardEl.addEventListener("pointerover", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (cell && aim === "bomb") previewBlast(Number(cell.dataset.i));
});
boardEl.addEventListener("pointerleave", clearBlast);
for (const t of ["hammer", "bomb", "swap"] as Tool[]) $(t).addEventListener("click", () => toggleAim(t));
$("nova").addEventListener("click", fireNova);
$("pauseBtn").innerHTML = icon("pause", 20);
$("pauseBtn").addEventListener("click", openPause);
$("resume").addEventListener("click", resume);
$("restart").addEventListener("click", () => (mode === "endless" ? startEndless() : puzzleRestart()));
$("pauseHome").addEventListener("click", () => (mode === "puzzle" && pzKind.kind === "level" ? showMap() : showHome()));
$("pauseHow").addEventListener("click", openTutorial);
$("mute").addEventListener("click", toggleMute);
$("homeSound").addEventListener("click", toggleMute);
$("homeHow").addEventListener("click", openTutorial);
$("homeMusic").addEventListener("click", toggleMusic);
$("music").addEventListener("click", toggleMusic);

$("oRescue").addEventListener("click", () => {
  showOnly(null);
  if (canNova(state)) return void fireNova();
  aim = state.tools.bomb > 0 ? "bomb" : "hammer";
  renderEndless();
});
$("oUndo").addEventListener("click", watchAdThenUndo);
$("again").addEventListener("click", () => startEndless());
$("overHome").addEventListener("click", showHome);
$("share").addEventListener("click", () => copyShare("shareOut", $("share")));

$("pUndo").innerHTML = `${icon("undo", 22)}Undo`;
$("pRestart").innerHTML = `${icon("restart", 22)}Restart`;
$("pHint").innerHTML = `${icon("bulb", 22)}Hint (ad)`;
$("pUndo").addEventListener("click", puzzleBack);
$("pRestart").addEventListener("click", puzzleRestart);
$("pHint").addEventListener("click", puzzleHintAd);
$("pdShare").addEventListener("click", () => copyShare("pdShareOut", $("pdShare")));
$("pdRetry").addEventListener("click", puzzleRestart);
$("pdEndless").addEventListener("click", () => {
  showOnly(null);
  if (pzKind.kind === "level") showMap();
  else playEndlessFromHome();
});
$("pdNext").addEventListener("click", () => pzKind.kind === "level" && openLevel(pzKind.level + 1));
$("pdHome").addEventListener("click", showHome);
$("playEndless").addEventListener("click", playEndlessFromHome);
$("playDaily").addEventListener("click", playDailyFromHome);
$("playJourney").addEventListener("click", playJourneyFromHome);
$("mapBack").innerHTML = icon("home", 20);
$("mapBack").addEventListener("click", showHome);
$("mapWorlds").addEventListener("click", (e) => {
  const node = (e.target as HTMLElement).closest<HTMLElement>(".lnode");
  if (node && !node.hasAttribute("disabled")) openLevel(Number(node.dataset.level));
});
$("wiGo").addEventListener("click", () => {
  showOnly(null);
  renderPuzzle();
});
window.addEventListener("resize", () => !mapEl.hidden && drawPaths());

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (aim) {
    aim = null;
    picked = null;
    renderEndless();
  } else if (!$("pause").hidden) resume();
});

/* ---------- Boot ---------- */
startEndless(true);
showHome();
