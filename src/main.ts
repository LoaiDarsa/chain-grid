import "./styles.css";
import { SIZE } from "./engine/board";
import { TILE_ODDS } from "./engine/dealer";
import { canUndo, dailyNumber, dailySeed, newGame, playMove, undo, type GameState, type Mode } from "./engine/game";
import { randomSeed } from "./engine/rng";
import { shareText } from "./engine/share";
import { PlaceholderAds, type AdProvider } from "./ui/ads";
import { track } from "./ui/analytics";
import { blip, pop, setMuted, shake, sleep, toast } from "./ui/effects";
import { load, save } from "./ui/storage";

const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
const tileColor = (v: number) => TILE_COLORS[Math.min(v, TILE_COLORS.length - 1)];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $("board");
const consoleEl = $("console");
const toastEl = $("toast");
const overEl = $("over");

const ads: AdProvider = new PlaceholderAds($("ad"), $("adCount"));

let state: GameState;
let busy = false;
let best = load<number>("best", 0);
let muted = load<boolean>("muted", false);
setMuted(muted);

// Build the board cells once.
boardEl.innerHTML = Array.from({ length: SIZE * SIZE }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join("");
const cells = [...boardEl.children] as HTMLButtonElement[];

$("odds").innerHTML = TILE_ODDS.map(
  ([tile, chance]) => `<span style="background:${tileColor(tile)}">${tile} · ${Math.round(chance * 100)}%</span>`,
).join("");

function paintTile(el: HTMLElement, v: number) {
  el.textContent = v ? String(v) : "";
  el.style.background = v ? tileColor(v) : "";
}

function dailyBestKey() {
  return `daily-${state.seed}`;
}

function render() {
  state.board.forEach((v, i) => {
    const c = cells[i];
    paintTile(c, v);
    c.classList.toggle("on", v !== 0);
    c.setAttribute("aria-label", `Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}, ${v ? "tile " + v : "empty"}`);
  });
  paintTile($("cur"), state.current);
  paintTile($("nxt"), state.next);
  $("score").textContent = String(state.score);
  $("best").textContent = String(best);
  $("sMoves").textContent = String(state.moves);
  $("sTop").textContent = String(state.topTile);
  $("sChain").textContent = state.longestChain ? `×${state.longestChain}` : "0";
  const undoOk = canUndo(state) && !busy;
  ($("undo") as HTMLButtonElement).disabled = !undoOk;
  $("oUndo").hidden = !canUndo(state);
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
}

function start(mode: Mode) {
  const today = new Date();
  state = newGame(mode, mode === "daily" ? dailySeed(today) : randomSeed());
  busy = false;
  $("mDaily").setAttribute("aria-pressed", String(mode === "daily"));
  $("mEndless").setAttribute("aria-pressed", String(mode === "endless"));
  const todayBest = load<number>(dailyBestKey(), 0);
  $("label").textContent =
    mode === "daily"
      ? `Daily #${dailyNumber(today)}: everyone gets the same tiles today${todayBest ? ` · your best today ${todayBest}` : ""}`
      : "Endless: fresh random tiles every game";
  overEl.hidden = true;
  track({ name: "game_start", mode });
  render();
}

async function place(index: number) {
  if (busy) return;
  const result = playMove(state, index);
  if (!result) return;

  busy = true;
  // Show the placed tile first, then play each merge step in order.
  const shown = state.board.slice();
  shown[index] = result.placedTile;
  state = { ...result.state, board: shown };
  render();
  pop(cells[index]);
  blip(0);

  for (const step of result.steps) {
    await sleep(140);
    step.group.forEach((i) => cells[i].classList.add("hit"));
    await sleep(170);
    step.group.forEach((i) => {
      cells[i].classList.remove("hit");
      shown[i] = 0;
    });
    shown[step.at] = step.to;
    render();
    pop(cells[step.at]);
    blip(step.chain + 1);
    if (step.chain > 1) {
      toast(toastEl, `Chain ×${step.chain}!`);
      shake(consoleEl);
    }
  }

  state = result.state;
  busy = false;
  if (state.score > best) {
    best = state.score;
    save("best", best);
  }
  if (state.mode === "daily" && state.score > load<number>(dailyBestKey(), 0)) save(dailyBestKey(), state.score);
  track({ name: "move", chain: result.steps.length, moves: state.moves });
  render();
  if (state.over) gameOver();
}

function gameOver() {
  $("oScore").textContent = String(state.score);
  $("oSub").textContent = `Top tile ${state.topTile} · longest chain ×${state.longestChain} · ${state.moves} moves`;
  $("shareOut").textContent = shareText(state, new Date(), location.origin + location.pathname);
  $("share").textContent = "Copy result to share";
  track({ name: "game_over", mode: state.mode, score: state.score, moves: state.moves, topTile: state.topTile });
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
