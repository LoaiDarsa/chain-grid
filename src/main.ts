import "./styles.css";
import { emptyCells, ROCK, SIZE } from "./engine/board";
import { nextStage, stageFor, STAGES } from "./engine/dealer";
import {
  canUndo,
  dailyNumber,
  dailySeed,
  dayStreak,
  levelOf,
  newGame,
  playMove,
  streakMultiplier,
  undo,
  type GameState,
  type Mode,
} from "./engine/game";
import { randomSeed } from "./engine/rng";
import { shareText } from "./engine/share";
import { PlaceholderAds, type AdProvider } from "./ui/ads";
import { track } from "./ui/analytics";
import {
  banner,
  blip,
  bump,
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
import { load, save } from "./ui/storage";
import { showTutorial } from "./ui/tutorial";

const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
const tileColor = (v: number) => TILE_COLORS[Math.min(v, TILE_COLORS.length - 1)];
const ROCK_COLOR = "#8d8499";
const DANGER_AT = 5;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $("board");
const consoleEl = $("console");
const toastEl = $("toast");
const bannerEl = $("banner");
const overEl = $("over");
const fx = new Particles($<HTMLCanvasElement>("fx"));
const ads: AdProvider = new PlaceholderAds($("ad"), $("adCount"));

let state: GameState;
let busy = false;
let best = load<number>("best", 0);
let bestAtStart = 0;
let celebratedBest = false;
let muted = load<boolean>("muted", false);
setMuted(muted);

// Build the board cells once.
boardEl.innerHTML = Array.from({ length: SIZE * SIZE }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join("");
const cells = [...boardEl.children] as HTMLButtonElement[];

function paintTile(el: HTMLElement, v: number) {
  el.textContent = v ? String(v) : "";
  el.style.background = v ? tileColor(v) : "";
}

/** Center of a cell, relative to `host`. */
function cellCenter(i: number, host: HTMLElement, pad = 0) {
  const c = cells[i].getBoundingClientRect();
  const h = host.getBoundingClientRect();
  return { x: c.left - h.left + c.width / 2 + pad, y: c.top - h.top + c.height / 2 + pad };
}

function today() {
  return new Date();
}
const dailyBestKey = () => `daily-${state.seed}`;
const playedDays = () => load<number[]>("days", []);
const currentDayStreak = () => dayStreak(playedDays(), dailyNumber(today()));

function renderSchedule(level: number) {
  $("sched").innerHTML = STAGES.map(
    (s) =>
      `<div class="${s.level === level ? "now" : ""}">Level ${s.level}${s.level === level ? " (now)" : ""}<small>${
        s.rockEvery ? `a rock every ${s.rockEvery} moves` : "no rocks"
      }</small><span>${s.odds
        .map(([t, p]) => `<em style="background:${tileColor(t)}">${t}: ${Math.round(p * 100)}%</em>`)
        .join("")}</span></div>`,
  ).join("");
}

function renderLabel() {
  const d = today();
  const free = emptyCells(state.board).length;
  const lab = $("label");
  lab.classList.toggle("alert", !state.over && free <= DANGER_AT);
  if (!state.over && free <= DANGER_AT) {
    lab.textContent = free === 1 ? "Danger: 1 square left!" : `Danger: ${free} squares left!`;
    return;
  }
  if (state.mode === "daily") {
    const streak = currentDayStreak();
    const todayBest = load<number>(dailyBestKey(), 0);
    const parts = [`Daily #${dailyNumber(d)}: same tiles for everyone today`];
    if (streak > 1) parts.push(`${streak}-day streak`);
    if (todayBest) parts.push(`your best today ${todayBest}`);
    $("label").textContent = parts.join(" · ");
  } else {
    $("label").textContent = "Endless: fresh random tiles every game";
  }
}

function render() {
  state.board.forEach((v, i) => {
    const c = cells[i];
    const rock = v === ROCK;
    paintTile(c, rock ? 0 : v);
    c.classList.toggle("on", v !== 0);
    c.classList.toggle("rock", rock);
    const warn = !state.over && i === state.rockTarget && v === 0;
    c.classList.toggle("warn", warn);
    if (warn) c.dataset.n = String(state.rockIn);
    else delete c.dataset.n;
    const what = rock ? "rock" : v ? "tile " + v : warn ? `empty, rock lands here in ${state.rockIn}` : "empty";
    c.setAttribute("aria-label", `Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}, ${what}`);
  });
  paintTile($("cur"), state.current);
  paintTile($("nxt"), state.next);
  $("score").textContent = String(state.score);
  $("best").textContent = String(best);
  $("sMoves").textContent = String(state.moves);
  $("sTop").textContent = String(state.topTile);
  $("sChain").textContent = state.longestChain ? `×${state.longestChain}` : "0";

  // Pace: level chip + progress to the next level.
  const level = levelOf(state);
  const lastDeal = state.dealt - 1;
  const stage = stageFor(lastDeal);
  const upcoming = nextStage(lastDeal);
  const progress = upcoming ? (lastDeal - stage.fromDeal) / (upcoming.fromDeal - stage.fromDeal) : 1;
  $("lvl").textContent = `Level ${level}`;
  $("lvlBar").style.width = `${Math.round(progress * 100)}%`;
  renderSchedule(level);

  // Hot streak: what the next merge is worth, and how hot the board glows.
  const nextMult = streakMultiplier(state.streak + 1);
  $("mult").textContent = `Streak ×${nextMult}`;
  $("mult").title = "Merge on moves in a row to multiply your points";
  consoleEl.style.setProperty("--heat", String(Math.min(state.streak / 5, 1)));

  // Threat: rock countdown chip and danger pulse.
  const rockChip = $("rock");
  rockChip.hidden = state.rockIn === null;
  if (state.rockIn !== null) rockChip.textContent = `Rock in ${state.rockIn}`;
  rockChip.classList.toggle("hot", state.rockIn !== null && state.rockIn <= 2);
  consoleEl.classList.toggle("danger", !state.over && emptyCells(state.board).length <= DANGER_AT);
  renderLabel();

  const undoOk = canUndo(state) && !busy;
  ($("undo") as HTMLButtonElement).disabled = !undoOk;
  $("oUndo").hidden = !canUndo(state);
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
}

function start(mode: Mode) {
  state = newGame(mode, mode === "daily" ? dailySeed(today()) : randomSeed());
  busy = false;
  bestAtStart = best;
  celebratedBest = false;
  $("mDaily").setAttribute("aria-pressed", String(mode === "daily"));
  $("mEndless").setAttribute("aria-pressed", String(mode === "endless"));
  overEl.hidden = true;
  track({ name: "game_start", mode });
  renderLabel();
  render();
}

async function place(index: number) {
  if (busy) return;
  const result = playMove(state, index);
  if (!result) return;

  busy = true;
  const { steps, multiplier } = result;
  // Show the placed tile first, then play each merge step in order.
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
    bump($("score"));
    pop(cells[step.at]);
    blip(step.chain + Math.min(result.state.streak, 5));
    vibrate(step.chain > 1 ? [20, 30, 30] : 15);

    const fxPos = cellCenter(step.at, boardEl.parentElement!, 40);
    fx.burst(fxPos.x, fxPos.y, tileColor(step.to), 12 + step.chain * 10, 1 + 0.35 * (step.chain - 1));
    const isLast = step === steps[steps.length - 1];
    const label = `+${Math.round(step.points * multiplier)}${isLast && multiplier > 1 ? ` ×${multiplier}` : ""}`;
    const fpos = cellCenter(step.at, consoleEl);
    floatText(consoleEl, fpos.x, fpos.y, label, step.chain > 1 || multiplier > 1);
    if (step.chain > 1) {
      toast(toastEl, `Chain ×${step.chain}!`);
      shake(consoleEl);
    }
    for (const r of step.smashed) {
      const p = cellCenter(r, boardEl.parentElement!, 40);
      fx.burst(p.x, p.y, ROCK_COLOR, 22, 1.3);
      const fp = cellCenter(r, consoleEl);
      floatText(consoleEl, fp.x, fp.y, "Smash!", true);
    }
    if (step.smashed.length) {
      crack();
      vibrate([10, 20, 40]);
    }
  }

  state = result.state;
  busy = false;
  render();

  // The threat answers back: a rock drops, or the countdown ticks.
  if (result.rockDropped !== null) {
    await sleep(60);
    drop(cells[result.rockDropped]);
    thud();
    shake(consoleEl);
    vibrate(35);
    const p = cellCenter(result.rockDropped, boardEl.parentElement!, 40);
    setTimeout(() => fx.burst(p.x, p.y, ROCK_COLOR, 14, 0.8), 300);
  } else if (state.rockIn !== null && state.rockIn <= 2) {
    tick(state.rockIn === 1);
  }
  if (!state.over && emptyCells(state.board).length <= DANGER_AT) setTimeout(heartbeat, 250);
  celebrate(result.levelUp, result.level);

  if (state.score > best) {
    best = state.score;
    save("best", best);
    render();
  }
  if (state.mode === "daily" && state.score > load<number>(dailyBestKey(), 0)) save(dailyBestKey(), state.score);
  track({ name: "move", chain: steps.length, moves: state.moves, streak: state.streak });
  if (state.over) setTimeout(gameOver, 450);
}

function levelIntro(level: number): string {
  const s = STAGES.find((x) => x.level === level)!;
  const prev = STAGES.find((x) => x.level === level - 1)!;
  const fresh = s.odds.map(([t]) => t).filter((t) => !prev.odds.some(([u]) => u === t));
  if (prev.rockEvery === null && s.rockEvery) return `Rocks start falling! Merge right next to a rock to smash it.`;
  const tiles = fresh.length ? `${fresh.join(", ")}s join the deck. ` : "";
  if (level === STAGES[STAGES.length - 1].level) return `${tiles}Final level: a rock every ${s.rockEvery} moves. Survive!`;
  return `${tiles}Rocks now fall every ${s.rockEvery} moves.`;
}

function celebrate(levelUp: boolean, level: number) {
  if (levelUp) {
    banner(bannerEl, `Level ${level}`, levelIntro(level));
    fanfare();
    fx.confetti(70);
    track({ name: "level_up", level, moves: state.moves });
    return;
  }
  const discovered = load<number>("discovered", 3);
  if (state.topTile > discovered) {
    save("discovered", state.topTile);
    banner(bannerEl, "New tile unlocked!", `You made your first ${state.topTile}. Can you reach ${state.topTile + 1}?`);
    fanfare();
    fx.confetti(90);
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
  $("oSub").textContent = `Level ${levelOf(state)} · top tile ${state.topTile} · chain ×${state.longestChain} · ${state.rocksSmashed} rocks smashed · ${state.moves} moves`;
  const badge = $("oBadge");
  if (state.mode === "daily") {
    badge.hidden = false;
    badge.textContent =
      streak > 1
        ? `${streak}-day streak! Keep it alive with Daily #${dailyNumber(d) + 1} tomorrow`
        : `Come back tomorrow for Daily #${dailyNumber(d) + 1} to start a streak`;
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
  renderLabel();
  render();
  overEl.hidden = false;
  $("again").focus();
}

async function watchAdThenUndo() {
  if (busy || !canUndo(state)) return;
  busy = true;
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
    tileColor,
    () => {
      save("tutorial-v2", true);
      track({ name: "tutorial_done" });
    },
  );
}

boardEl.addEventListener("click", (e) => {
  const cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (cell) place(Number(cell.dataset.i));
});
$("mDaily").addEventListener("click", () => start("daily"));
$("mEndless").addEventListener("click", () => start("endless"));
$("restart").addEventListener("click", () => start(state.mode));
$("again").addEventListener("click", () => start(state.mode));
$("undo").addEventListener("click", watchAdThenUndo);
$("oUndo").addEventListener("click", watchAdThenUndo);
$("howBtn").addEventListener("click", openTutorial);
$("mute").addEventListener("click", () => {
  muted = !muted;
  setMuted(muted);
  save("muted", muted);
  render();
});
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

start("daily");
if (!load<boolean>("tutorial-v2", false)) openTutorial();
