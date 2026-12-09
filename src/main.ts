import "./styles.css";
import { blastArea, emptyCells, ROCK, sizeOf } from "./engine/board";
import { nextStage, stageFor, STAGES } from "./engine/dealer";
import {
  canUndo,
  choosePerk,
  dailyNumber,
  dailySeed,
  dayStreak,
  levelOf,
  newGame,
  playMove,
  streakMultiplier,
  undo,
  useBomb,
  useHammer,
  useSwap,
  type GameState,
  type Mode,
  type MoveResult,
} from "./engine/game";
import { goalText, rewardText, type Reward } from "./engine/goals";
import { PERKS, type PerkId } from "./engine/perks";
import { randomSeed } from "./engine/rng";
import { shareText } from "./engine/share";
import { PlaceholderAds, type AdProvider } from "./ui/ads";
import { track } from "./ui/analytics";
import {
  banner,
  blip,
  boom,
  bump,
  chime,
  clearBanners,
  crack,
  drop,
  fanfare,
  floatText,
  heartbeat,
  Particles,
  pop,
  setMuted,
  shake,
  sleep,
  thud,
  tick,
  toast,
  vibrate,
} from "./ui/effects";
import { GOAL_ICON, icon, PERK_ICON, TOOL_ICON, type IconName } from "./ui/icons";
import { miniBoard, paintMini, type Picture } from "./ui/miniboard";
import { load, save } from "./ui/storage";
import { showTutorial } from "./ui/tutorial";

const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
const tileColor = (v: number) => TILE_COLORS[Math.min(v, TILE_COLORS.length - 1)];
const ROCK_COLOR = "#8d8499";
const DANGER_AT = 5;
const COLLECTION_SIZE = 9;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $("board");
const consoleEl = $("console");
const toastEl = $("toast");
const bannerEl = $("banner");
const overEl = $("over");
const fx = new Particles($<HTMLCanvasElement>("fx"));
const ads: AdProvider = new PlaceholderAds($("ad"), $("adCount"));

type Aim = "hammer" | "bomb" | null;
let state: GameState;
let busy = false;
let aim: Aim = null;
let best = load<number>("best", 0);
let bestAtStart = 0;
let celebratedBest = false;
let muted = load<boolean>("muted", false);
let shownScore = 0;
let cells: HTMLButtonElement[] = [];
setMuted(muted);

/* ---------- Board cells ---------- */

function buildCells(n: number) {
  boardEl.style.setProperty("--n", String(n));
  boardEl.innerHTML = Array.from({ length: n * n }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join("");
  cells = [...boardEl.children] as HTMLButtonElement[];
}

function paintTile(el: HTMLElement, v: number) {
  el.textContent = v > 0 ? String(v) : "";
  el.style.background = v > 0 ? tileColor(v) : "";
}

/** Center of an element, relative to `host`. */
function centerOf(el: Element, host: HTMLElement, pad = 0) {
  const c = el.getBoundingClientRect();
  const h = host.getBoundingClientRect();
  return { x: c.left - h.left + c.width / 2 + pad, y: c.top - h.top + c.height / 2 + pad };
}
const cellCenter = (i: number, host: HTMLElement, pad = 0) => centerOf(cells[i], host, pad);
const fxAt = (i: number) => cellCenter(i, boardEl.parentElement!, 40);

/* ---------- Helpers ---------- */

const today = () => new Date();
const dailyBestKey = () => `daily-${state.seed}`;
const playedDays = () => load<number[]>("days", []);
const currentDayStreak = () => dayStreak(playedDays(), dailyNumber(today()));
const bestTileEver = () => Math.max(load<number>("discovered", 3), state?.topTile ?? 0);

let scoreAnim = 0;
function setScore(to: number) {
  const el = $("score");
  const from = shownScore;
  shownScore = to;
  cancelAnimationFrame(scoreAnim);
  if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) {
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

function rockText(s: (typeof STAGES)[number]) {
  if (!s.rockEvery) return "no rocks";
  const per = s.rocksPerDrop ?? 1;
  const what = per > 1 ? `${per} rocks` : "a rock";
  return s.rockEvery === 1 ? `${what} every move` : `${what} every ${s.rockEvery} moves`;
}

function renderSchedule(level: number) {
  $("sched").innerHTML = STAGES.map(
    (s) =>
      `<div class="${s.level === level ? "now" : ""}">Level ${s.level}${s.level === level ? " (now)" : ""}<small>${s.boardSize}×${s.boardSize} · ${rockText(s)}</small><span>${s.odds
        .map(([t, p]) => `<em style="background:${tileColor(t)}">${t}: ${Math.round(p * 100)}%</em>`)
        .join("")}</span></div>`,
  ).join("");
}

function renderCollection() {
  const top = bestTileEver();
  $("collection").innerHTML = Array.from({ length: COLLECTION_SIZE }, (_, k) => {
    const v = k + 1;
    return v <= top
      ? `<span style="background:${tileColor(v)}" title="You've made a ${v}">${v}</span>`
      : `<span class="locked" title="Make a ${v} to unlock">${icon("lock", 20)}</span>`;
  }).join("");
  $("collectionNote").textContent = top >= COLLECTION_SIZE ? `All ${COLLECTION_SIZE} collected!` : `Make a ${top + 1} to unlock the next one.`;
}

function renderLabel() {
  const free = emptyCells(state.board).length;
  const lab = $("label");
  const danger = !state.over && free <= DANGER_AT;
  lab.classList.toggle("alert", danger);
  if (danger) lab.textContent = free === 1 ? "1 square left!" : `${free} squares left!`;
  else lab.textContent = state.mode === "daily" ? `Daily #${dailyNumber(today())}` : "Endless";
}

function renderGoal() {
  const bar = $("goal");
  const g = state.goal;
  bar.classList.toggle("idle", !g);
  bar.classList.toggle("urgent", !!g && g.movesLeft <= 3);
  if (!g) {
    $("goalIcon").innerHTML = "";
    $("goalText").textContent = state.over ? "" : state.goalGap <= 1 ? "Next goal next move" : `Next goal in ${state.goalGap} moves`;
    $("goalLeft").textContent = "";
    $("goalReward").innerHTML = "";
    return;
  }
  $("goalIcon").innerHTML = icon(GOAL_ICON[g.kind], 22);
  $("goalText").textContent = goalText(g);
  $("goalBar").style.width = `${Math.round((g.progress / g.target) * 100)}%`;
  $("goalLeft").textContent = `${g.movesLeft} left`;
  $("goalReward").innerHTML = icon(TOOL_ICON[g.reward], 20, `Reward: ${rewardText(g)}`);
}

function renderTool(id: "hammer" | "bomb" | "swap", count: number, enabled: boolean) {
  const el = $<HTMLButtonElement>(id);
  el.innerHTML = `${icon(TOOL_ICON[id], 30)}${count > 0 ? `<b>${count}</b>` : ""}`;
  el.disabled = !enabled;
  if (id !== "swap") el.setAttribute("aria-pressed", String(aim === id));
}

function render() {
  if (cells.length !== state.board.length) buildCells(sizeOf(state.board));
  const n = sizeOf(state.board);
  state.board.forEach((v, i) => {
    const c = cells[i];
    const rock = v === ROCK;
    paintTile(c, v);
    c.classList.toggle("on", v !== 0);
    c.classList.toggle("rock", rock);
    const warn = !state.over && v === 0 && state.rockTargets.includes(i);
    c.classList.toggle("warn", warn);
    if (warn) c.dataset.n = String(state.rockIn);
    else delete c.dataset.n;
    const what = rock ? "rock" : v ? "tile " + v : warn ? `empty, rock lands here in ${state.rockIn}` : "empty";
    c.setAttribute("aria-label", `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}, ${what}`);
  });
  paintTile($("cur"), state.current);
  paintTile($("nxt"), state.next);
  setScore(state.score);
  $("best").textContent = String(best);
  $("sMoves").textContent = String(state.moves);
  $("sTop").textContent = String(state.topTile);
  $("sGoals").textContent = String(state.goalsDone);
  $("perkList").innerHTML = state.perks.map((p) => `<span>${icon(PERK_ICON[p], 22)}${PERKS[p].name}</span>`).join("");

  // Pace: level chip + progress to the next level.
  const level = levelOf(state);
  const lastDeal = state.dealt - 1;
  const stage = stageFor(lastDeal);
  const upcoming = nextStage(lastDeal);
  const progress = upcoming ? (lastDeal - stage.fromDeal) / (upcoming.fromDeal - stage.fromDeal) : 1;
  $("lvl").textContent = `Level ${level}`;
  $("lvlBar").style.width = `${Math.round(progress * 100)}%`;
  renderSchedule(level);

  // Combo: only visible while it's going.
  const combo = $("combo");
  combo.hidden = state.streak < 2;
  if (state.streak >= 2) combo.innerHTML = `${icon("flame", 18)}×${streakMultiplier(state.streak)}`;
  consoleEl.style.setProperty("--heat", String(Math.min(state.streak / 5, 1)));

  // Threat.
  const rockChip = $("rock");
  rockChip.hidden = state.rockIn === null;
  if (state.rockIn !== null) {
    const count = Math.max(state.rockTargets.length, stage.rocksPerDrop ?? 1);
    rockChip.innerHTML = `${icon("rock", 20)}${count > 1 ? `×${count} ` : ""}in ${state.rockIn}`;
  }
  rockChip.classList.toggle("hot", state.rockIn !== null && state.rockIn <= 2);
  consoleEl.classList.toggle("danger", !state.over && emptyCells(state.board).length <= DANGER_AT);

  // Goal + tools.
  renderGoal();
  renderTool("hammer", state.hammers, !busy && state.hammers > 0);
  renderTool("bomb", state.bombs, !busy && state.bombs > 0);
  renderTool("swap", state.swaps, !busy && !state.over && state.swaps > 0 && state.current !== state.next);
  boardEl.classList.toggle("aiming", aim !== null);
  if (aim !== "bomb") clearBlast();

  ($("undo") as HTMLButtonElement).disabled = !canUndo(state) || busy;
  $("oUndo").hidden = !canUndo(state);
  $("oRescue").hidden = state.hammers + state.bombs <= 0;
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
  renderLabel();
}

/* ---------- Game flow ---------- */

function start(mode: Mode, quiet = false) {
  state = newGame(mode, mode === "daily" ? dailySeed(today()) : randomSeed());
  busy = false;
  aim = null;
  bestAtStart = best;
  celebratedBest = false;
  shownScore = 0;
  $("score").textContent = "0";
  $("modeLabel").textContent = mode === "daily" ? `Daily #${dailyNumber(today())}` : "Endless";
  overEl.hidden = true;
  $("perk").hidden = true;
  clearBanners(bannerEl);
  buildCells(sizeOf(state.board));
  if (!quiet) track({ name: "game_start", mode });
  render();
  renderCollection();
}

async function place(index: number) {
  if (busy) return;
  const result = playMove(state, index);
  if (!result) return;

  busy = true;
  const { steps, multiplier } = result;
  // Show the placed tile first, then play each merge step in order (on the old board).
  const shown = state.board.slice();
  shown[index] = result.placedTile;
  state = { ...state, board: shown, current: result.state.current, next: result.state.next };
  render();
  pop(cells[index]);
  blip(0);

  for (const step of steps) {
    await sleep(80);
    step.group.forEach((i) => cells[i].classList.add("hit"));
    await sleep(110);
    step.group.forEach((i) => {
      cells[i].classList.remove("hit");
      shown[i] = 0;
    });
    step.smashed.forEach((i) => (shown[i] = 0));
    shown[step.at] = step.to;
    state = { ...state, board: shown, score: state.score + Math.round(step.points * multiplier) };
    render();
    pop(cells[step.at]);
    blip(step.chain + Math.min(result.state.streak, 5));
    vibrate(step.chain > 1 ? [20, 30, 30] : 15);

    const p = fxAt(step.at);
    fx.burst(p.x, p.y, tileColor(step.to), 12 + step.chain * 10, 1 + 0.35 * (step.chain - 1));
    const isLast = step === steps[steps.length - 1];
    const label = `+${Math.round(step.points * multiplier)}${isLast && multiplier > 1 ? ` ×${multiplier}` : ""}`;
    const fp = cellCenter(step.at, consoleEl);
    floatText(consoleEl, fp.x, fp.y, label, step.chain > 1 || multiplier > 1);
    if (step.chain > 1) {
      toast(toastEl, `Chain ×${step.chain}!`);
      shake(consoleEl);
      await sleep(120); // a tiny hit-stop so big moments land
    }
    for (const r of step.smashed) {
      const rp = fxAt(r);
      fx.burst(rp.x, rp.y, ROCK_COLOR, 22, 1.3);
      const rf = cellCenter(r, consoleEl);
      floatText(consoleEl, rf.x, rf.y, "Smash!", true);
    }
    if (step.smashed.length) {
      crack();
      vibrate([10, 20, 40]);
    }
  }
  if (result.state.streak >= 3 && steps.length) toast(toastEl, `Combo ×${streakMultiplier(result.state.streak)}!`, 700);

  state = result.state;
  if (result.grew) await showGrowth(result);
  else render();

  // The threat answers back: rocks drop, or the countdown ticks.
  if (result.rocksDropped.length) {
    await sleep(60);
    for (const d of result.rocksDropped) {
      drop(cells[d]);
      const p = fxAt(d);
      setTimeout(() => fx.burst(p.x, p.y, ROCK_COLOR, 14, 0.8), 300);
    }
    thud();
    shake(consoleEl);
    vibrate(35);
  } else if (state.rockIn !== null && state.rockIn <= 2) {
    tick(state.rockIn === 1);
  }
  if (!state.over && emptyCells(state.board).length <= DANGER_AT) setTimeout(heartbeat, 250);

  await handleGoal(result);
  if (!result.grew) celebrate(result.levelUp, result.level);
  else celebrateUnlocks();

  if (state.score > best) {
    best = state.score;
    save("best", best);
  }
  if (state.mode === "daily" && state.score > load<number>(dailyBestKey(), 0)) save(dailyBestKey(), state.score);
  track({ name: "move", chain: steps.length, moves: state.moves, streak: state.streak });
  busy = false;
  render();
  if (state.perkOffer) setTimeout(showPerks, result.grew ? 900 : 0);
  else if (state.over) setTimeout(gameOver, 450);
}

async function showGrowth(result: MoveResult) {
  const grew = result.grew!;
  const oldCells = new Set(Array.from({ length: grew.from * grew.from }, (_, i) => grew.map(i)));
  buildCells(grew.to);
  render();
  cells.forEach((c, i) => {
    if (oldCells.has(i)) return;
    c.style.animationDelay = `${(i % 7) * 30 + Math.floor(i / grew.to) * 20}ms`;
    c.classList.add("fresh");
    setTimeout(() => {
      c.classList.remove("fresh");
      c.style.animationDelay = "";
    }, 900);
  });
  banner(bannerEl, `The board grows to ${grew.to}×${grew.to}!`, levelIntro(result.level), 2000, icon("room", 44));
  fanfare();
  fx.confetti(90);
  vibrate([30, 40, 60]);
  track({ name: "board_grew", size: grew.to, moves: state.moves });
  await sleep(450);
}

/** A reward icon bursts out of the goal bar and flies into its toolbar button. */
async function flyReward(reward: Reward) {
  const from = $("goalReward").getBoundingClientRect();
  const to = $(reward).getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "fly";
  el.innerHTML = icon(TOOL_ICON[reward], 44);
  document.body.append(el);
  const x0 = from.left + from.width / 2 - 22;
  const y0 = from.top + from.height / 2 - 22;
  const x1 = to.left + to.width / 2 - 22;
  const y1 = to.top + to.height / 2 - 22;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced && el.animate) {
    const anim = el.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(.4) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${x0}px, ${y0 - 40}px) scale(1.8) rotate(-12deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 60}px) scale(1.4) rotate(8deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${x1}px, ${y1}px) scale(.7) rotate(0deg)`, opacity: 1 },
      ],
      { duration: 900, easing: "cubic-bezier(.45,0,.3,1)" },
    );
    await anim.finished.catch(() => undefined);
  }
  el.remove();
  const tool = $(reward);
  tool.classList.remove("gain");
  void tool.offsetWidth;
  tool.classList.add("gain");
  const p = centerOf(tool, boardEl.parentElement!, 40);
  fx.burst(p.x, p.y, "#ffd84d", 26, 1);
  chime();
}

async function handleGoal(result: MoveResult) {
  const gr = result.goalResult;
  const bar = $("goal");
  if (gr?.status === "done") {
    const g = gr.goal;
    bar.classList.remove("win");
    void bar.offsetWidth;
    bar.classList.add("win");
    fanfare();
    vibrate([20, 30, 50]);
    banner(bannerEl, `You won a ${rewardText(g)}!`, toolHint(g.reward), 1500, icon(TOOL_ICON[g.reward], 44));
    // Show the reward on the bar for the flight, then the bar clears.
    bar.classList.remove("idle");
    $("goalIcon").innerHTML = icon(GOAL_ICON[g.kind], 22);
    $("goalText").textContent = "Goal complete!";
    $("goalLeft").textContent = "";
    $("goalBar").style.width = "100%";
    $("goalReward").innerHTML = icon(TOOL_ICON[g.reward], 20);
    await flyReward(g.reward);
    track({ name: "goal_done", kind: g.kind, reward: g.reward });
  } else if (gr?.status === "failed") {
    toast(toastEl, "Goal missed", 800);
    track({ name: "goal_failed", kind: gr.goal.kind });
  }
  if (result.newGoal) {
    bar.classList.remove("win");
    void bar.offsetWidth;
    bar.classList.add("win");
    blip(3);
  }
}

function toolHint(r: Reward) {
  return r === "hammer" ? "Smash any rock or tile." : r === "bomb" ? "Blow up a 3×3 area." : "Trade your Now and Next tiles.";
}

function levelIntro(level: number): string {
  const s = STAGES.find((x) => x.level === level)!;
  const prev = STAGES.find((x) => x.level === level - 1)!;
  const fresh = s.odds.map(([t]) => t).filter((t) => !prev.odds.some(([u]) => u === t));
  const tiles = fresh.length ? `${fresh.join(", ")}s join the deck. ` : "";
  if (prev.rockEvery === null && s.rockEvery) return "Rocks start falling! Merge right next to a rock to smash it.";
  if ((s.rocksPerDrop ?? 1) > (prev.rocksPerDrop ?? 1)) return `Rock storm: ${rockText(s)}. Survive!`;
  return `${tiles}Now ${rockText(s)}.`;
}

function celebrate(levelUp: boolean, level: number) {
  if (levelUp) {
    banner(bannerEl, `Level ${level}`, levelIntro(level), 1600, icon("rock", 44));
    fanfare();
    fx.confetti(70);
    track({ name: "level_up", level, moves: state.moves });
    return;
  }
  celebrateUnlocks();
}

function celebrateUnlocks() {
  const discovered = load<number>("discovered", 3);
  if (state.topTile > discovered) {
    save("discovered", state.topTile);
    banner(bannerEl, `New tile: ${state.topTile}!`, `Added to your collection. Can you make a ${state.topTile + 1}?`, 1800, icon("tileUp", 44));
    fanfare();
    fx.confetti(90);
    vibrate([30, 40, 60]);
    track({ name: "tile_unlocked", tile: state.topTile });
    renderCollection();
    return;
  }
  if (!celebratedBest && bestAtStart > 0 && state.score > bestAtStart) {
    celebratedBest = true;
    toast(toastEl, "New best!", 1100);
    fx.confetti(40);
  }
}

function showPerks() {
  const offer = state.perkOffer;
  if (!offer) return;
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
  $("perk").hidden = false;
  (box.firstElementChild as HTMLElement | null)?.focus();
}

function pickPerk(id: PerkId, offer: PerkId[]) {
  const next = choosePerk(state, id);
  if (!next) return;
  state = next;
  $("perk").hidden = true;
  banner(bannerEl, PERKS[id].name, id === "toolkit" ? "One of each tool!" : "Active for the rest of this game.", 1200, icon(PERK_ICON[id], 44));
  if (id === "toolkit") chime();
  else blip(4);
  track({ name: "perk_chosen", perk: id, offered: offer });
  render();
  if (state.over) setTimeout(gameOver, 300);
}

function gameOver() {
  const d = today();
  let streak = 0;
  if (state.mode === "daily") {
    const days = playedDays();
    const n = dailyNumber(d);
    if (!days.includes(n)) save("days", [...days, n].slice(-60));
    streak = currentDayStreak();
  }
  $("oScore").textContent = String(state.score);
  $("oSub").textContent = `Level ${levelOf(state)} · top tile ${state.topTile} · ${state.goalsDone} goals`;
  const badge = $("oBadge");
  if (state.mode === "daily") {
    badge.hidden = false;
    badge.textContent =
      streak > 1 ? `${streak} days in a row! Come back tomorrow for Daily #${dailyNumber(d) + 1}` : `New Daily tomorrow: #${dailyNumber(d) + 1}`;
  } else if (celebratedBest) {
    badge.hidden = false;
    badge.textContent = "New personal best!";
  } else {
    badge.hidden = true;
  }
  $("shareOut").textContent = shareText(state, d, { url: location.origin + location.pathname, dayStreak: streak });
  $("share").textContent = "Copy result to share";
  track({
    name: "game_over",
    mode: state.mode,
    score: state.score,
    moves: state.moves,
    topTile: state.topTile,
    level: levelOf(state),
    rocksSmashed: state.rocksSmashed,
  });
  render();
  renderCollection();
  overEl.hidden = false;
  (state.hammers + state.bombs > 0 ? $("oRescue") : $("again")).focus();
}

/* ---------- Tools ---------- */

function toggleAim(tool: "hammer" | "bomb") {
  const count = tool === "hammer" ? state.hammers : state.bombs;
  if (busy || count <= 0) return;
  aim = aim === tool ? null : tool;
  if (aim) toast(toastEl, aim === "hammer" ? "Tap a rock or tile to smash it" : "Tap where to drop the bomb", 1200);
  render();
}

function clearBlast() {
  for (const c of cells) c.classList.remove("blast");
}

function previewBlast(i: number) {
  clearBlast();
  if (aim !== "bomb") return;
  for (const c of blastArea(i, sizeOf(state.board))) cells[c].classList.add("blast");
}

async function useToolAt(index: number) {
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
    cells[c].classList.add("smash");
    const p = fxAt(c);
    fx.burst(p.x, p.y, state.board[c] === ROCK ? ROCK_COLOR : tileColor(state.board[c]), tool === "bomb" ? 18 : 26, tool === "bomb" ? 1.7 : 1.4);
  }
  if (tool === "bomb") {
    boom();
    const flash = document.createElement("div");
    flash.className = "flash";
    consoleEl.append(flash);
    setTimeout(() => flash.remove(), 400);
    vibrate([40, 30, 80]);
  } else {
    crack();
    vibrate([20, 30, 40]);
  }
  shake(consoleEl);
  await sleep(tool === "bomb" ? 320 : 260);
  for (const c of area) cells[c].classList.remove("smash");
  state = next;
  busy = false;
  track({ name: "booster_used", booster: tool, rescue: wasOver });
  if (wasOver) toast(toastEl, "Saved! Keep going", 1000);
  render();
}

function doSwap() {
  if (busy) return;
  const next = useSwap(state);
  if (!next) return;
  state = next;
  pop($("cur"));
  pop($("nxt"));
  blip(2);
  track({ name: "booster_used", booster: "swap", rescue: false });
  render();
}

async function watchAdThenUndo() {
  if (busy || !canUndo(state)) return;
  busy = true;
  aim = null;
  overEl.hidden = true;
  render();
  const rewarded = await ads.showRewarded();
  busy = false;
  if (rewarded) {
    state = undo(state) ?? state;
    track({ name: "undo_ad_completed" });
    toast(toastEl, "Move undone");
  }
  render();
}

function openTutorial() {
  showTutorial(
    $("how"),
    { step: $("howStep"), title: $("howTitle"), demo: $("howDemo"), text: $("howText"), next: $<HTMLButtonElement>("howNext") },
    () => {
      save("tutorial-v5", true);
      track({ name: "tutorial_done" });
    },
  );
}

/* ---------- Events ---------- */

boardEl.addEventListener("click", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (aim) useToolAt(i);
  else place(i);
});
boardEl.addEventListener("pointerover", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (cell && aim === "bomb") previewBlast(Number(cell.dataset.i));
});
boardEl.addEventListener("pointerleave", clearBlast);
$("hammer").addEventListener("click", () => toggleAim("hammer"));
$("bomb").addEventListener("click", () => toggleAim("bomb"));
$("swap").addEventListener("click", doSwap);
$("oRescue").addEventListener("click", () => {
  overEl.hidden = true;
  aim = state.bombs > 0 ? "bomb" : "hammer";
  toast(toastEl, aim === "bomb" ? "Tap where to drop the bomb" : "Tap a rock or tile to smash it", 1400);
  render();
});
$("restart").addEventListener("click", () => start(state.mode));
$("again").addEventListener("click", () => start(state.mode));
$("undo").addEventListener("click", watchAdThenUndo);
$("oUndo").addEventListener("click", watchAdThenUndo);
$("howBtn").addEventListener("click", openTutorial);
function toggleMute() {
  muted = !muted;
  setMuted(muted);
  save("muted", muted);
  render();
  renderHome();
}
$("mute").addEventListener("click", toggleMute);
$("homeSound").addEventListener("click", toggleMute);
$("share").addEventListener("click", async () => {
  const button = $("share");
  track({ name: "share_clicked", mode: state.mode });
  try {
    await navigator.clipboard.writeText($("shareOut").textContent ?? "");
    button.textContent = "Copied. Paste it in a group chat";
  } catch {
    button.textContent = "Select the text above to copy it";
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && aim) {
    aim = null;
    render();
  }
});

/* ---------- Guide (side panel) ---------- */

const GUIDE: Array<[IconName, string, string]> = [
  ["hammer", "Hammer", "Smash one rock or tile."],
  ["bomb", "Bomb", "Blow up a 3×3 area."],
  ["swap", "Swap", "Trade your Now and Next tiles."],
  ["rock", "Rock", "Blocks a square. Merge right next to it to smash it."],
  ["warn", "Red square", "A rock lands here soon. The number is the moves left."],
  ["flame", "Combo", "Merge on moves in a row for up to ×3 points."],
  ["target", "Goal", "Beat it before the moves run out to win a tool."],
];
$("guide").innerHTML = GUIDE.map(([ic, name, text]) => `<li>${icon(ic, 32)}<b>${name}</b><span>${text}</span></li>`).join("");

/* ---------- Home screen ---------- */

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
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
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

function renderHome() {
  const n = dailyNumber(today());
  const playedToday = playedDays().includes(n);
  const inProgress = !!state && !state.over && state.moves > 0;
  const firstVisit = best === 0 && !playedDays().length && !inProgress;
  const play = $("playDaily");
  const endless = $("playEndless");
  if (inProgress) {
    play.innerHTML = `Continue<small>${state.mode === "daily" ? `Daily #${n}` : "Endless"} · ${state.score} points</small>`;
    endless.textContent = state.mode === "endless" ? "New Endless game" : "Endless mode";
  } else if (playedToday) {
    play.innerHTML = `Play Daily #${n} again<small>Your best today: ${load<number>(`daily-${dailySeed(today())}`, 0)}</small>`;
    endless.textContent = "Endless mode";
  } else {
    play.innerHTML = firstVisit ? "Play" : `Play Daily #${n}<small>Same puzzle for everyone today</small>`;
    endless.textContent = "Endless mode";
  }
  endless.hidden = firstVisit;
  $("dailyInfo").textContent = firstVisit
    ? "A quick puzzle: about 3 minutes a game."
    : playedToday
      ? `Next Daily in ${untilTomorrow()}`
      : "";
  const streak = currentDayStreak();
  const tiles = Math.min(bestTileEver(), COLLECTION_SIZE);
  $("homeStats").innerHTML = firstVisit
    ? ""
    : [
        [icon("star", 22), String(best), "Best score"],
        [icon("flame", 22), String(streak), streak === 1 ? "Day in a row" : "Days in a row"],
        [icon("tileUp", 22), `${tiles}/${COLLECTION_SIZE}`, "Tiles"],
      ]
        .map(([ic, val, lab]) => `<div class="stat"><b>${ic}${val}</b><small>${lab}</small></div>`)
        .join("");
  $("homeSound").textContent = muted ? "Sound off" : "Sound on";
  $("homeSound").setAttribute("aria-pressed", String(muted));
}

let homeClock = 0;
function showHome() {
  overEl.hidden = true;
  aim = null;
  homeEl.hidden = false;
  renderHome();
  runHero();
  clearInterval(homeClock);
  homeClock = window.setInterval(renderHome, 30_000);
  $("playDaily").focus();
}

function hideHome() {
  homeEl.hidden = true;
  clearTimeout(heroTimer);
  clearInterval(homeClock);
}

function playFromHome(mode: Mode) {
  const inProgress = !!state && !state.over && state.moves > 0;
  hideHome();
  if (!(mode === "daily" && inProgress)) start(mode);
  else render();
  if (!load<boolean>("tutorial-v5", false)) openTutorial();
}

$("playDaily").addEventListener("click", () => playFromHome("daily"));
$("playEndless").addEventListener("click", () => {
  hideHome();
  start("endless");
  if (!load<boolean>("tutorial-v5", false)) openTutorial();
});
$("homeHow").addEventListener("click", openTutorial);
$("toHome").addEventListener("click", showHome);
$("overHome").addEventListener("click", showHome);

start("daily", true);
showHome();
