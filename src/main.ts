import "./styles.css";
import { areAdjacent, blastArea, emptyCells, isRock, neighbors, ROCK, ROCK2, sizeOf, VOID } from "./engine/board";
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
import { HANDMADE } from "./engine/handmade";
import { isOpen, journeyProgress, LEVELS_PER_WORLD, stepInWorld, TOTAL_LEVELS, worldAt, worldOf } from "./engine/journey";
import { fullLives, gainLives, MAX_LIVES, nextHeartIn, settle, spendLife, type Lives } from "./engine/lives";
import { chestProgress, chestReward, chestStars, CHEST_STARS, LABEL_WEIGHT, THEMES, type ThemeId } from "./engine/chests";
import builtLevels from "./engine/levels.json";
import { generatePuzzle, glowAt, goalProgress, goalText, guideStep, puzzleHint, puzzleStars, soClose, puzzleMove, starsFor, starZones, startPuzzle, tierFor, tilesOn, type Puzzle, type PuzzleState } from "./engine/puzzle";
import { randomSeed } from "./engine/rng";
import { shareDaily, shareEndless } from "./engine/share";
import { PlaceholderAds, type AdProvider } from "./ui/ads";
import { track } from "./ui/analytics";
import { BoardView, paintTile, ROCK_COLOR, setTheme, THEME_PALETTES, tileColor } from "./ui/boardview";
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
const mapEl = $("map");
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
  for (const id of ["over", "pdone", "perk", "pause", "how", "worldIntro", "pfail", "confirm", "nohearts", "chest", "themes", "settings"]) $(id).hidden = $(id) !== el;
}

function setMode(m: Mode) {
  mode = m;
  pendingTap = null;
  view.setGlow([]); // glowing squares belong to one puzzle; renderPuzzle sets them again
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
const LEVELS = builtLevels as Puzzle[];
const LABELS = LEVELS.map((l) => l.label ?? "normal");
const inLevel = () => mode === "puzzle" && pzKind.kind === "level";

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

const TIER_NAME = ["Gentle", "Medium", "Tough"];
const starRow = (n: number, size: number) => [1, 2, 3].map((k) => `<span class="${k <= n ? "" : "off"}">${icon("star", size)}</span>`).join("");
/** Win-screen stars land one at a time, each with a rising note (like a star meter filling). */
function revealStars(n: number) {
  const host = $("pdStars");
  host.innerHTML = starRow(n, 52);
  host.querySelectorAll<HTMLElement>("span").forEach((el, i) => {
    el.style.animationDelay = `${0.15 + i * 0.28}s`;
    el.classList.add("land");
    if (i < n) setTimeout(() => blip(4 + i * 2), 150 + i * 280);
  });
}

/* ---------- Hearts ---------- */

const now = () => Date.now();
const hearts = (): Lives => settle(load<Lives>("lives", fullLives(now())), now());
function setHearts(l: Lives) {
  save("lives", l);
  renderHearts();
}
function clock(ms: number) {
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
function heartRow(n: number, size = 22) {
  return Array.from({ length: MAX_LIVES }, (_, k) => `<span class="${k < n ? "" : "off"}">${icon("heart", size)}</span>`).join("");
}
/** Hearts chips on the map, the home screen and the out-of-hearts card. */
function renderHearts() {
  const l = hearts();
  const wait = nextHeartIn(l, now());
  const text = l.count >= MAX_LIVES ? "Full" : `+1 in ${clock(wait)}`;
  for (const id of ["mapHearts", "homeHearts"]) {
    const el = $(id);
    el.innerHTML = `${icon("heart", 20)}<b>${l.count}</b><small>${text}</small>`;
    el.setAttribute("aria-label", `${l.count} of ${MAX_LIVES} hearts. ${l.count >= MAX_LIVES ? "Full." : `Next heart in ${clock(wait)}.`}`);
  }
  $("nhClock").textContent = l.count > 0 ? "You have a heart again!" : `Next heart in ${clock(wait)}`;
  ($("nhPlay") as HTMLButtonElement).hidden = l.count <= 0;
  if (!$("pfail").hidden) renderFailHearts();
}
setInterval(() => {
  if (!mapEl.hidden || !homeEl.hidden || !$("nohearts").hidden || !$("pfail").hidden) renderHearts();
}, 1000);

/**
 * An attempt in progress is remembered, so closing the page mid-level counts
 * like quitting (otherwise a refresh would be a free restart).
 */
const ATTEMPT_KEY = "attempt";
function markAttempt(moved: boolean) {
  if (inLevel()) save(ATTEMPT_KEY, { level: (pzKind as { level: number }).level, moved });
}
function clearAttempt() {
  save(ATTEMPT_KEY, null);
}
function settleAbandonedAttempt() {
  const a = load<{ level: number; moved: boolean } | null>(ATTEMPT_KEY, null);
  if (a?.moved) {
    const l = spendLife(hearts(), now());
    if (l) setHearts(l);
  }
  clearAttempt();
}

/** Does leaving / restarting now cost a heart? (A Journey level with tiles placed and not solved.) */
const attemptAtStake = () => inLevel() && !!pz && pz.step > 0 && !pz.solved && !pz.failed;

function loseHeart() {
  const l = spendLife(hearts(), now());
  if (l) setHearts(l);
  clearAttempt();
}

/* ---------- Confirm card ---------- */
let confirmYes: (() => void) | null = null;
function confirmCard(title: string, text: string, yes: string, onYes: () => void) {
  $("cfTitle").textContent = title;
  $("cfText").textContent = text;
  $("cfYes").textContent = yes;
  confirmYes = onYes;
  showOnly($("confirm"));
  $("cfNo").focus();
}

/* ---------- Puzzle screen ---------- */

function hintStock() {
  return load<number>("hints", 0);
}

/**
 * The tile queue, grouped into star zones: the first `par` tiles are the 3-star budget,
 * the next ones keep 2 stars, the rest 1. A zone the player has used up dims, so spare
 * tiles read as "stars you still hold" instead of tiles the level forgot to use.
 */
/** Long levels: the tile to place now, big, and the next ones after it (only `view` tiles are shown). */
function viewQueueHtml(p: Puzzle, step: number, solved: boolean): string {
  if (solved) return "";
  const next = p.queue.slice(step, step + (p.view ?? 3));
  return (
    `<div class="vq"><small>Now</small>${next.slice(0, 1).map((t) => `<span class="now" style="background:${tileColor(t)}">${t}</span>`).join("")}</div>` +
    `<div class="vq"><small>Next</small><div class="qt">${next.slice(1).map((t) => `<span style="background:${tileColor(t)}">${t}</span>`).join("")}</div></div>`
  );
}

function queueHtml(par: number, queue: readonly number[], step: number, solved: boolean): string {
  const zones = starZones(par, queue.length);
  let html = "";
  let k = 0;
  while (k < queue.length) {
    const zone = zones[k];
    let end = k;
    while (end < queue.length && zones[end] === zone) end++;
    const lost = !solved && step >= end;
    const earned = solved && starsFor(par, step) === zone;
    const tiles = queue
      .slice(k, end)
      .map((t, j) => {
        const at = k + j;
        const cls = at < step ? "used" : at === step && !solved ? "now" : solved ? "left" : "";
        return `<span class="${cls}" data-q="${at}" style="background:${tileColor(t)}">${t}</span>`;
      })
      .join("");
    html += `<div class="qz${lost ? " lost" : ""}${earned ? " earned" : ""}" data-zone="${zone}"><i class="zl" aria-label="${zone} star${zone > 1 ? "s" : ""}">${icon("star", 11).repeat(zone)}</i><div class="qt">${tiles}</div></div>`;
    k = end;
  }
  return html;
}

/** Level finale: every tile you didn't need pops off the queue, one after the other, rising in pitch. */
async function spareFinale() {
  const left = [...$("queue").querySelectorAll<HTMLElement>("span.left")];
  for (let i = 0; i < left.length; i++) {
    left[i].classList.add("cash");
    blip(2 + i);
    await sleep(left.length > 4 ? 90 : 130);
  }
  if (left.length) await sleep(260);
}

function renderPuzzle() {
  if (!pz) return;
  const p = pz.puzzle;
  view.setGlow(p.glow ?? [], (p.glow ?? []).filter((c) => glowAt(pz!, c) === "lit"));
  view.paint(pz.board, { hint: hintCell });
  const long = p.view !== undefined;
  // Long levels (Dec 15): moves left and the stars you're still on track for, instead of Moves / Par.
  $("scoreLab").textContent = long ? "Moves left" : "Moves";
  $("score").textContent = String(long ? p.queue.length - pz.step : pz.step);
  shownScore = pz.step;
  $("bestLab").textContent = p.tidy ? "Tiles on board" : long ? "Stars" : "Par";
  if (p.tidy) {
    // Tidy levels: the tiles on the board, against the star marks. Merging brings it down, a dumped tile pushes it up.
    const left = tilesOn(pz.board);
    const on = puzzleStars(p, pz.step, pz.board);
    $("best").innerHTML =
      `<span class="tidynow s${on}">${left}</span>` +
      `<small class="tilesnow">${icon("star", 11)}${icon("star", 11)}${icon("star", 11)} ≤${p.tidy[0]} · ${icon("star", 11)}${icon("star", 11)} ≤${p.tidy[1]}</small>`;
  } else if (long) {
    const on = pz.solved ? puzzleStars(p, pz.step) : puzzleStars(p, pz.step + 1);
    $("best").innerHTML = `<span class="starsnow">${[1, 2, 3].map((k) => `<span class="${k <= on ? "" : "off"}">${icon("star", 18)}</span>`).join("")}</span>`;
  } else $("best").textContent = String(p.par);
  // Guided step: the hand points at one square, with one short line above the board.
  const guide = pz.solved || pz.failed ? null : guideStep(pz);
  view.cells.forEach((c, i) => c.classList.toggle("guide", !!guide && i === guide.at));
  $("guideTip").hidden = !guide;
  if (guide) $("guideTip").textContent = guide.text;
  $("pfoot").hidden = !!p.guide;
  // Goals: one line each, ticked when reached.
  $("pgoal").innerHTML =
    p.goals
      .map(
        (g, i) =>
          `<span class="pg ${pz!.done[i] ? "done" : ""}"><span class="gicon">${icon(pz!.done[i] ? "check" : GOAL_ICON[g.kind], 22)}</span><b>${goalText(g)}</b>${goalCounter(pz!, i)}</span>`,
      )
      .join(""); // how many tiles are left, and what each is worth, is shown by the star zones below
  $("queue").innerHTML = long ? viewQueueHtml(p, pz.step, pz.solved) : queueHtml(p.par, p.queue, pz.step, pz.solved);
  $("queue").classList.toggle("long", !long && p.queue.length > 8);
  $("queue").classList.toggle("view", long);
  const level = inLevel();
  ($("pRestart") as HTMLButtonElement).disabled = busy || !pz.step || pz.solved;
  $("pRestart").innerHTML = `${icon("restart", 22)}Restart${level && attemptAtStake() ? ` <small>−1 ${icon("heart", 14)}</small>` : ""}`;
  ($("pHint") as HTMLButtonElement).disabled = busy || pz.solved || pz.failed;
  const stock = hintStock();
  $("pHint").innerHTML = `${icon("bulb", 22)}Hint <small>${stock ? `×${stock}` : "(ad)"}</small>`;
  const lab = $("label");
  lab.classList.toggle("alert", pz.failed);
  const label = level ? pz.puzzle.label : undefined;
  const where = level ? `Level ${(pzKind as { level: number }).level}${label === "hard" ? " · Hard" : label === "superhard" ? " · Super Hard" : ""}` : TIER_NAME[p.tier];
  lab.textContent = pz.failed
    ? pz.board.includes(0)
      ? "Out of tiles."
      : "Board full."
    : pz.solved
      ? "Solved!"
      : level
        ? where // the goal card and the star zones already say what 3 stars take
        : `${where} · solve it in ${p.par} moves for 3 stars`;
  consoleEl.dataset.label = label ?? "";
}

function startPuzzleMode(resume = true) {
  setMode("puzzle");
  setMood("puzzle");
  showOnly(null);
  busy = false;
  aim = null;
  const p = pzKind.kind === "daily" ? todaysPuzzle() : LEVELS[pzKind.level - 1];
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
      markAttempt(false);
      track({ name: "level_start", level: pzKind.level, attempt: levelAttempts });
    }
  }
  view.build(Math.sqrt(p.board.length));
  renderPuzzle();
}

async function puzzlePlace(index: number) {
  if (busy || !pz) return;
  const guide = guideStep(pz);
  if (guide && index !== guide.at) {
    // a guided step: only the square the hand points at works; nudge it
    const c = view.cells[guide.at];
    c.classList.remove("nudge");
    void c.offsetWidth;
    c.classList.add("nudge");
    return;
  }
  const r = puzzleMove(pz, index);
  if (!r) return;
  busy = true;
  hintCell = null;
  if (pz.step === 0) markAttempt(true);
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
  else if (pz.failed) await puzzleFailed();
}

async function puzzleFailed() {
  thud();
  shake(consoleEl);
  const why = pz!.board.includes(0) ? (pz!.puzzle.view !== undefined ? "Out of moves" : "Out of tiles") : "Board full";
  toast(toastEl, why, 900);
  if (pzKind.kind === "daily") {
    track({ name: "puzzle_failed", day: dailyNumber(today()), attempt: dayRecord().attempts });
    return; // the Daily is free: restart from the button below the board
  }
  loseHeart();
  track({ name: "level_failed", level: pzKind.level, attempt: levelAttempts });
  await sleep(800);
  const close = soClose(pz!);
  $("pfTitle").textContent = close ? "So close!" : `${why}!`;
  $("pfGoals").innerHTML = failGoals(pz!);
  $("pfSub").textContent = close
    ? "One more merge would have done it."
    : pz!.puzzle.view !== undefined
      ? "Keep equal numbers next to each other so they can merge, and build in one spot."
      : `This one takes ${pz!.puzzle.par} well-placed tiles. Look for where each merge lands.`;
  renderFailHearts();
  showOnly($("pfail"));
  ($("pfRetry").hidden ? $("pfAd") : $("pfRetry")).focus();
}

/** A live counter next to a goal that has something to count (Brick Out style: the number goes down as you play). */
function goalCounter(state: PuzzleState, i: number): string {
  const g = state.puzzle.goals[i];
  // "Make a N": a little ladder of the numbers on the way, lit as you make them.
  if (g.kind === "make" && !state.done[i] && state.puzzle.view !== undefined) {
    const top = Math.max(state.bestMade, ...state.board);
    const steps = [];
    for (let v = 2; v <= g.tile; v++) steps.push(`<span class="${v <= top ? "got" : ""}${v === g.tile ? " goal" : ""}" style="--lc:${tileColor(v)}">${v}</span>`);
    return `<span class="ladder" aria-label="Biggest so far: ${top}">${steps.join("")}</span>`;
  }
  if (state.done[i] || g.kind === "make" || g.kind === "chain") return "";
  const { have, need } = goalProgress(state, i);
  if (g.kind === "clear") return `<small class="gcount">${tilesOn(state.board)} tiles</small>`;
  if (g.kind === "rocks") return `<small class="gcount">${state.board.filter(isRock).length} left</small>`;
  return `<small class="gcount">${have}/${need}</small>`;
}

/** One line per goal with how far this attempt really got. Numbers come straight from the board, never padded. */
function failGoals(state: PuzzleState): string {
  return state.puzzle.goals
    .map((g, i) => {
      const { have, need, left } = goalProgress(state, i);
      const what =
        g.kind === "make"
          ? have >= 2 ? `Biggest merge: ${have} of ${need}` : "No merges yet"
          : g.kind === "chain"
            ? `Best chain: ${have} of ${need}`
            : g.kind === "clear"
              ? `${tilesOn(state.board)} tiles left on the board`
              : g.kind === "glow"
                ? `Squares lit: ${have} of ${need}`
                : g.kind === "order"
                  ? `Made: ${have} of ${need}`
                  : `Rocks smashed: ${have} of ${need}`;
      const pct = Math.round((100 * Math.min(have, need)) / need);
      return `<li class="${left === 0 ? "done" : ""}"><span class="gicon">${icon(left === 0 ? "check" : GOAL_ICON[g.kind], 22)}</span><span class="gtxt"><b>${goalText(g)}</b><small>${left === 0 ? "Done" : what}</small><i class="gbar"><i style="width:${pct}%"></i></i></span></li>`;
    })
    .join("");
}

function renderFailHearts() {
  const l = hearts();
  $("pfHearts").innerHTML = heartRow(l.count, 26);
  $("pfRetry").hidden = l.count <= 0;
  $("pfAd").hidden = l.count > 0;
  $("pfWait").textContent = l.count > 0 ? `${l.count} heart${l.count === 1 ? "" : "s"} left` : `Out of hearts. Next one in ${clock(nextHeartIn(l, now()))}`;
}

async function puzzleSolved() {
  const p = pz!.puzzle;
  const moves = pz!.step;
  const stars = puzzleStars(p, moves, pz!.board);
  fanfare();
  fx.confetti(140);
  vibrate([30, 40, 80]);
  await spareFinale();
  if (pzKind.kind === "level") return levelSolved(pzKind.level, stars, moves, p.par);

  const prev = dayRecord();
  const better = !prev.solved || stars > prev.stars || (stars === prev.stars && moves < (prev.moves ?? Infinity));
  const rec: DailyRecord = better ? { solved: true, stars, moves, attempts: prev.attempts, hint: usedHint } : prev;
  save(dayRecordKey(), rec);
  const n = dailyNumber(today());
  const days = solvedDays();
  if (!days.includes(n)) save("days", [...days, n].slice(-120));
  track({ name: "puzzle_solved", day: n, moves, par: p.par, attempts: rec.attempts, hint: usedHint });
  await sleep(300);

  const streak = currentDayStreak();
  $("pdTitle").textContent = stars === 3 ? "Perfect!" : "Solved!";
  revealStars(stars);
  $("pdShareOut").hidden = false;
  $("pdShare").className = "btn pri";
  $("pdSub").textContent = `${moves} moves · par ${p.par} · ${rec.attempts <= 1 ? "first try" : `try ${rec.attempts}`}${usedHint ? " · used a hint" : ""}`;
  $("pdBadge").textContent = streak > 1 ? `${streak} days in a row! New puzzle in ${untilTomorrow()}` : `New puzzle in ${untilTomorrow()}`;
  $("pdChest").innerHTML = "";
  $("pdShareOut").textContent = shareDaily(
    { goals: p.goals, par: p.par, moves: rec.moves, stars: rec.stars, attempts: rec.attempts, usedHint: rec.hint },
    today(),
    { url: location.origin + location.pathname, dayStreak: streak },
  );
  $("pdShare").textContent = "Copy result to share";
  $("pdNext").hidden = true;
  $("pdShare").hidden = false;
  // Two small buttons at most: a retry while 3 stars are still open, otherwise Endless; and Home.
  $("pdRetry").textContent = "Try for 3 stars";
  $("pdRetry").hidden = stars >= 3;
  $("pdEndless").textContent = "Play Endless";
  $("pdEndless").hidden = stars < 3;
  $("pdHome").hidden = false;
  showOnly($("pdone"));
  $("pdShare").focus();
}

/* ---------- Star chests ---------- */

const chestWeighted = () => chestStars(journeyStars(), LABELS);
function chestBar(weighted = chestWeighted()) {
  const { into } = chestProgress(weighted);
  return `${icon("chest", 26)}<span class="cbar"><i style="width:${Math.round((into / CHEST_STARS) * 100)}%"></i></span><small>${into}/${CHEST_STARS}</small>`;
}

/** Open every chest the player has earned but not opened yet, one after the other. */
async function openPendingChests() {
  for (;;) {
    const opened = load<number>("chestsOpened", 0);
    if (chestProgress(chestWeighted()).earned <= opened) return;
    await showChest(opened + 1);
  }
}

function showChest(n: number): Promise<void> {
  const r = chestReward(n);
  return new Promise((resolve) => {
    $("chTitle").textContent = `Star chest ${n}`;
    $("chIcon").innerHTML = icon("chest", 96);
    $("chIcon").classList.remove("open");
    $("chRewards").innerHTML = "";
    $("chGo").textContent = "Open it!";
    $("chGo").onclick = () => {
      if (!$("chIcon").classList.contains("open")) {
        $("chIcon").classList.add("open");
        fanfare();
        fx.confetti(120);
        vibrate([30, 40, 80]);
        const items: string[] = [];
        if (r.hints) items.push(`<li>${icon("bulb", 34)}<b>+${r.hints}</b> hint${r.hints > 1 ? "s" : ""}</li>`);
        if (r.hearts) items.push(`<li>${icon("heart", 34)}<b>${r.hearts >= MAX_LIVES ? "Full" : `+${r.hearts}`}</b> heart${r.hearts > 1 ? "s" : ""}</li>`);
        if (r.theme) items.push(`<li>${icon("palette", 34)}<b>${THEME_PALETTES[r.theme].name}</b> tile theme</li>`);
        $("chRewards").innerHTML = items.join("");
        $("chGo").textContent = r.theme ? "Collect & try the theme" : "Collect";
        return;
      }
      save("chestsOpened", n);
      save("hints", hintStock() + r.hints);
      setHearts(gainLives(hearts(), now(), r.hearts));
      if (r.theme) {
        save("themes", [...new Set([...unlockedThemes(), r.theme])]);
        applyTheme(r.theme);
      }
      track({ name: "chest_opened", chest: n });
      showOnly(null);
      resolve();
    };
    showOnly($("chest"));
    $("chGo").focus();
  });
}

/* ---------- Themes ---------- */

const unlockedThemes = (): ThemeId[] => ["candy", ...load<ThemeId[]>("themes", [])];
function applyTheme(id: ThemeId) {
  setTheme(id);
  save("theme", id);
  if (mode === "endless" && state) renderEndless();
  else renderPuzzle();
  renderHome();
}
function showThemes() {
  const have = unlockedThemes();
  const current = load<ThemeId>("theme", "candy");
  $("thList").innerHTML = THEMES.map((id, i) => {
    const open = have.includes(id);
    const swatch = THEME_PALETTES[id].colors.slice(0, 6).map((c, k) => `<span style="background:${c}">${k + 1}</span>`).join("");
    return `<button class="theme ${id === current ? "on" : ""}" data-theme="${id}" ${open ? "" : "disabled"}>
      <b>${THEME_PALETTES[id].name}</b><span class="sw">${swatch}</span><small>${open ? (id === current ? "In use" : "Tap to use") : `${icon("lock", 14)} Star chest ${i * 2}`}</small></button>`;
  }).join("");
  showOnly($("themes"));
}

/* ---------- Level complete ---------- */

async function levelSolved(level: number, stars: number, moves: number, par: number) {
  const all = journeyStars();
  const before = all[level - 1] ?? 0;
  const weightedBefore = chestWeighted();
  all[level - 1] = Math.max(before, stars);
  save("journey", all);
  clearAttempt();
  const total = journeyProgress(all).total;
  const worldDone = stepInWorld(level) === LEVELS_PER_WORLD - 1 && before === 0;
  const gained = chestWeighted() - weightedBefore;
  track({ name: "level_complete", level, stars, moves, par, attempts: levelAttempts, hint: usedHint });
  if (worldDone) track({ name: "world_complete", world: worldOf(level).index + 1 });
  await sleep(300);

  $("pdTitle").textContent = worldDone ? `${worldOf(level).name} complete!` : stars === 3 ? `Level ${level}: perfect!` : `Level ${level} done!`;
  revealStars(stars);
  // Long levels speak in moves to spare, not "par" (jargon first-timers don't know).
  const spare = pz!.puzzle.queue.length - moves;
  const left = tilesOn(pz!.board);
  const movesText = pz!.puzzle.tidy
    ? `${left} tile${left === 1 ? "" : "s"} left on the board · ${spare} move${spare === 1 ? "" : "s"} to spare`
    : pz!.puzzle.view !== undefined
      ? `Done with ${spare} move${spare === 1 ? "" : "s"} to spare`
      : `${moves} moves · par ${par}`;
  $("pdSub").textContent = `${movesText}${stars > before && before ? " · new best!" : ""}${usedHint ? " · used a hint" : ""}`;
  const weight = LABEL_WEIGHT[LABELS[level - 1]];
  $("pdBadge").textContent = worldDone
    ? `New world unlocked: ${worldOf(level + 1).name}`
    : gained > 0
      ? `+${gained} chest star${gained > 1 ? "s" : ""}${weight > 1 ? ` (×${weight}, ${LABELS[level - 1] === "hard" ? "Hard" : "Super Hard"} level)` : ""}`
      : `${total} stars on your Journey`;
  $("pdChest").innerHTML = chestBar();
  $("pdShareOut").hidden = true;
  // One big button (Next) and two small ones (replay, map). Share stays on the Daily, where it matters;
  // Home is one tap away on the map.
  $("pdShare").hidden = true;
  $("pdNext").hidden = level >= TOTAL_LEVELS;
  $("pdNext").textContent = `Next: level ${level + 1}`;
  $("pdRetry").textContent = stars < 3 ? "Replay for 3 stars" : "Play again";
  $("pdRetry").hidden = false;
  $("pdEndless").textContent = "Journey map";
  $("pdEndless").hidden = false;
  $("pdHome").hidden = true;
  showOnly($("pdone"));
  if (worldDone) {
    fx.confetti(160);
    fanfare();
  }
  $("pdNext").focus();
  await sleep(500);
  await openPendingChests();
  showOnly($("pdone"));
  $("pdChest").innerHTML = chestBar();
}

/* ---------- Restart, leave, hint ---------- */

function puzzleRestart() {
  if (busy) return;
  if (attemptAtStake()) {
    confirmCard("Restart this level?", "This attempt counts as a loss: you lose a heart.", "Restart (−1 heart)", () => {
      loseHeart();
      retryLevel();
    });
    return;
  }
  if (inLevel()) return retryLevel();
  startPuzzleMode(false);
  blip(2);
}

/** Start the current Journey level again (needs a heart). */
function retryLevel() {
  if (!inLevel()) return;
  const level = (pzKind as { level: number }).level;
  if (hearts().count <= 0) return showNoHearts(level);
  startPuzzleMode(false);
  blip(2);
}

/** Leave the puzzle screen; a Journey attempt in progress costs a heart. */
function leavePuzzle(to: () => void) {
  if (attemptAtStake()) {
    confirmCard("Leave this level?", "You've placed tiles, so leaving counts as a loss: you lose a heart.", "Leave (−1 heart)", () => {
      loseHeart();
      to();
    });
    return;
  }
  clearAttempt();
  to();
}

async function puzzleHintUse() {
  if (busy || !pz || pz.solved || pz.failed) return;
  const stock = hintStock();
  if (stock > 0) save("hints", stock - 1);
  else {
    busy = true;
    renderPuzzle();
    $("adWhy").textContent = "Your hint unlocks when the countdown ends.";
    const rewarded = await ads.showRewarded();
    busy = false;
    if (!rewarded || !pz) return renderPuzzle();
    track({ name: "hint_ad_completed" });
  }
  const h = puzzleHint(pz);
  usedHint = true;
  if (h === null) {
    toast(toastEl, "No solution from here. Restart to try again", 1600);
    hintCell = null;
  } else {
    hintCell = h;
    toast(toastEl, "Place your tile on the glowing square", 1200);
  }
  renderPuzzle();
}

/* ---------- Out of hearts ---------- */

let noHeartsLevel = 1;
function showNoHearts(level: number) {
  noHeartsLevel = level;
  $("nhIcon").innerHTML = icon("heartbreak", 64);
  renderHearts();
  showOnly($("nohearts"));
  $("nhAd").focus();
}
async function heartFromAd(after: () => void) {
  $("adWhy").textContent = "Your heart arrives when the countdown ends.";
  showOnly(null);
  const ok = await ads.showRewarded();
  if (ok) {
    setHearts(gainLives(hearts(), now(), 1));
    track({ name: "heart_ad_completed" });
    toast(toastEl, "+1 heart", 900);
  }
  after();
}

/* =====================================================================
   JOURNEY MAP
   ===================================================================== */

/** Open a level; the first level of a world starts with that world's intro card. */
function openLevel(level: number) {
  if (!isOpen(journeyStars(), level)) return;
  if (hearts().count <= 0) {
    if (mapEl.hidden) showMap();
    return showNoHearts(level);
  }
  hideHome();
  mapEl.hidden = true;
  pzKind = { kind: "level", level };
  levelAttempts = 0;
  pz = null;
  startPuzzleMode(false);
  // Guided levels start right away: the hand on the board says what to do (testers: lost, too much reading).
  if (pz && (pz as PuzzleState).puzzle.guide) {
    showOnly(null);
    renderPuzzle();
  } else showGoalCard(level);
}

/** Before every level: what to do and what 3 stars take. A new world's first level opens with that world's intro on the same card. */
const LESSON = new Map(HANDMADE.map((h) => [h.level, h.lesson]));

/** A one-line explanation the first time a goal or board element shows up on the road. */
function firstTimeTip(level: number): string | null {
  const p = LEVELS[level - 1];
  const before = LEVELS.slice(0, level - 1);
  const seen = (test: (q: Puzzle) => boolean) => before.some(test);
  const hasGoal = (q: Puzzle, kind: string) => q.goals.some((g) => g.kind === kind);
  if (p.tidy && !p.guide && !seen((q) => !!q.tidy && !q.guide))
    return "Stars count the tiles you leave on the board. Make every tile you place merge: a tile parked in a corner costs a star.";
  if (hasGoal(p, "clear") && !seen((q) => hasGoal(q, "clear")))
    return "New goal: three tiles merge into one, so every merge clears tiles. Finish with a single tile on the board.";
  if (hasGoal(p, "order") && !seen((q) => hasGoal(q, "order")))
    return "New goal: an order. Every merge that makes that number counts, chain merges too.";
  if (p.board.includes(ROCK2) && !seen((q) => q.board.includes(ROCK2)))
    return "A numbered rock takes two hits: the first merge next to it cracks it, the next one breaks it. One chain can do both.";
  const walls = (q: Puzzle) => {
    const n = Math.round(Math.sqrt(q.board.length));
    const inside = (i: number) => i >= n && i < n * (n - 1) && i % n > 0 && i % n < n - 1;
    return q.board.filter((v, i) => v === VOID && inside(i)).length >= 2; // one middle hole is a shape, not rooms
  };
  if (walls(p) && !seen(walls)) return "Walls split the board into rooms. Tiles only merge with tiles they touch, so build each room toward the doorway.";
  return null;
}

function showGoalCard(level: number) {
  const p = pz!.puzzle;
  const label = LABELS[level - 1];
  const best = journeyStars()[level - 1] || 0;
  const newWorld = stepInWorld(level) === 0 && !(best > 0);
  const world = worldOf(level);
  const card = $("worldIntro").querySelector(".modal")!;
  card.setAttribute("data-label", label);
  $("wiIcon").innerHTML = newWorld ? icon(world.icon, 64) : "";
  $("wiStep").textContent = newWorld ? `World ${world.index + 1}: ${world.name}` : label === "normal" ? world.name : `${label === "hard" ? "Hard" : "Super Hard"} level · stars count ×${LABEL_WEIGHT[label]}`;
  $("wiTitle").textContent = `Level ${level}`;
  $("wiText").textContent = newWorld ? world.intro : "";
  $("wiGoals").innerHTML = p.goals.map((g) => `<li><span class="gicon">${icon(GOAL_ICON[g.kind], 26)}</span><span class="gtxt"><b>${goalText(g)}</b></span></li>`).join("");
  const bestRow = best > 0 ? `<span class="wibest">Your best ${[1, 2, 3].map((k) => `<span class="${k <= best ? "" : "off"}">${icon("star", 16)}</span>`).join("")}</span>` : "";
  $("wiPar").innerHTML = p.tidy
    ? `${p.queue.length} moves · ${[1, 2, 3].map(() => icon("star", 16)).join("")}&nbsp;leave ${p.tidy[0]} tiles or fewer${bestRow}`
    : p.view !== undefined
      ? `${p.queue.length} moves${bestRow}`
      : `${[1, 2, 3].map(() => icon("star", 18)).join("")} in ${p.par} moves${bestRow}`;
  // Teaching levels (hand-made) carry their one-line lesson, the way a tutorial level would; so does the first
  // level with a new goal or board element (like Candy Crush introducing a blocker).
  const tip = LESSON.get(level) ?? firstTimeTip(level);
  $("wiTip").innerHTML = tip ? `${icon("bulb", 18)}<span>${tip}</span>` : "";
  showOnly($("worldIntro"));
  $("wiGo").focus();
}

function renderMap() {
  const stars = journeyStars();
  const { total, next } = journeyProgress(stars);
  $("mapStars").innerHTML = `${icon("star", 22)}${total}`;
  $("mapChest").innerHTML = chestBar();
  renderHearts();
  // Show every world up to the one you're in, plus the next one (locked) as a teaser.
  const lastWorld = Math.min(Math.floor((next - 1) / LEVELS_PER_WORLD) + 1, Math.ceil(TOTAL_LEVELS / LEVELS_PER_WORLD) - 1);
  const parts: string[] = [];
  for (let w = 0; w <= lastWorld; w++) {
    const world = worldAt(w);
    const first = w * LEVELS_PER_WORLD + 1;
    const worldStars = Array.from({ length: LEVELS_PER_WORLD }, (_, k) => stars[first - 1 + k] ?? 0).reduce((a, b) => a + b, 0);
    const nodes = Array.from({ length: LEVELS_PER_WORLD }, (_, k) => {
      const L = first + k;
      const st = stars[L - 1] ?? 0;
      const open = isOpen(stars, L);
      const label = LABELS[L - 1];
      const cls = `${st ? "done" : open ? "now" : "locked"} ${label}`;
      const tag = label === "hard" ? `<span class="ltag">Hard</span>` : label === "superhard" ? `<span class="ltag">Super Hard</span>` : "";
      const x = Math.round(50 + 30 * Math.sin(k * 0.95 + w));
      const name = `Level ${L}${label === "hard" ? ", Hard" : label === "superhard" ? ", Super Hard" : ""}`;
      return `<button class="lnode ${cls}" data-level="${L}" style="--x:${x}%" ${open ? "" : "disabled"} aria-label="${name}${st ? `, ${st} stars` : open ? ", play" : ", locked"}">
        ${tag}<span class="lnum">${open ? L : icon("lock", 22)}</span>${st ? `<span class="lstars">${starRow(st, 14)}</span>` : ""}</button>`;
    }).join("");
    parts.push(`<section class="world" style="--wc:${world.color}">
      <header class="whead">${icon(world.icon, 34)}<div><small>World ${w + 1}</small><b>${world.name}</b></div><span>${icon("star", 16)}${worldStars}/${LEVELS_PER_WORLD * 3}</span></header>
      <div class="path">${nodes}</div></section>`);
  }
  if (next > TOTAL_LEVELS) parts.push(`<p class="soon">${icon("star", 28)}You've finished every level so far. New worlds are on the way!</p>`);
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
  ["rock", "Rock", "Blocks a square. Any merge that touches it smashes it."],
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
    $(textId).hidden = false;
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
  if (homeEl.hidden || $("hero").hidden) return;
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
  const { next } = journeyProgress(jstars);
  const firstVisit = best === 0 && !solvedDays().length && !endlessInProgress && !dayRecord().attempts && next === 1;

  // Home is just: hearts, Play, and two small cards (Loai, Dec 14: "too messy with info").
  // Everything else (collection, how to play, sound, themes) is behind the settings button.
  const jp = $("playJourney");
  jp.innerHTML = firstVisit ? "Play" : `Play<small>Level ${next}</small>`;
  $("homeHearts").hidden = firstVisit;
  $("homeTag").hidden = !firstVisit;
  $("hero").hidden = !firstVisit;
  renderHearts();
  const play = $("playEndless");
  play.hidden = firstVisit;
  play.innerHTML = `${icon("bolt", 26)}<b>Endless</b><small>${endlessInProgress ? "Continue" : best ? `Best ${best}` : "Rock waves"}</small>`;

  const daily = $("playDaily");
  daily.hidden = firstVisit;
  $("dIcon").innerHTML = icon("calendar", 26);
  $("dTitle").textContent = "Daily";
  const rec = dayRecord();
  const inProgress = pz && pzKind.kind === "daily" && pz.puzzle.seed === dailySeed(today()) && pz.history.length > 0 && !pz.solved;
  const streak = currentDayStreak();
  $("dSub").innerHTML = rec.solved
    ? starRow(rec.stars, 16)
    : inProgress
      ? "Continue"
      : streak > 1
        ? `${icon("flame", 14)}${streak} days`
        : "New today";
  renderCollection();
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
$("pauseThemes").addEventListener("click", showThemes);
$("homeThemes").addEventListener("click", showThemes);
$("homeMenu").innerHTML = icon("gear", 24);
$("homeMenu").addEventListener("click", () => {
  renderHome();
  showOnly($("settings"));
});
$("stClose").addEventListener("click", () => showOnly(null));
$("thList").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".theme");
  if (!b || b.hasAttribute("disabled")) return;
  applyTheme(b.dataset.theme as ThemeId);
  showThemes();
});
$("thClose").addEventListener("click", () => {
  showOnly(null);
  if (homeEl.hidden && mapEl.hidden) resume();
});
$("cfYes").addEventListener("click", () => {
  const f = confirmYes;
  confirmYes = null;
  showOnly(null);
  f?.();
});
$("cfNo").addEventListener("click", () => {
  confirmYes = null;
  showOnly(null);
});
$("pfRetry").addEventListener("click", retryLevel);
$("pfAd").addEventListener("click", () =>
  heartFromAd(() => {
    renderFailHearts();
    showOnly($("pfail"));
  }),
);
$("pfMap").addEventListener("click", () => {
  clearAttempt();
  showMap();
});
$("nhAd").addEventListener("click", () => heartFromAd(() => showNoHearts(noHeartsLevel)));
$("nhPlay").addEventListener("click", () => openLevel(noHeartsLevel));
$("nhEndless").addEventListener("click", () => {
  showOnly(null);
  playEndlessFromHome();
});
$("nhDaily").addEventListener("click", () => {
  showOnly(null);
  mapEl.hidden = true;
  playDailyFromHome();
});
$("nhBack").addEventListener("click", showMap);
$("pauseHome").addEventListener("click", () => {
  if (mode === "puzzle") leavePuzzle(inLevel() ? showMap : showHome);
  else showHome();
});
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

$("pRestart").addEventListener("click", puzzleRestart);
$("pHint").addEventListener("click", puzzleHintUse);
$("pdShare").addEventListener("click", () => copyShare("pdShareOut", $("pdShare")));
$("pdRetry").addEventListener("click", () => (inLevel() ? retryLevel() : puzzleRestart()));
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
setTheme(unlockedThemes().includes(load<ThemeId>("theme", "candy")) ? load<ThemeId>("theme", "candy") : "candy");
settleAbandonedAttempt();
startEndless(true);
showHome();
