/**
 * Builds the data files for the Chain Grid dashboard (a private claude.ai Data artifact).
 * Run: npx vite-node tools/dashboard/build-data.ts   → tools/dashboard/out/*.json, then upload them to the dashboard.
 *
 * Every file is {rows, meta}; meta carries this script so readers can see how each number was made.
 * Level difficulty comes from the same simulated player as scripts/difficulty.ts (600 tries per level).
 * Endless numbers come from `npm run sim 300` saved to /tmp/sim_now.txt.
 * There is no real player data yet: the game's analytics hook sends nothing anywhere.
 */
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { playout } from "../../scripts/difficulty";
import LEVELS from "../../src/engine/levels.json";
import { goalText, type Puzzle } from "../../src/engine/puzzle";
import { labelOf, levelPlan, LEVELS_PER_WORLD, slotOf, worldOf } from "../../src/engine/journey";
import { CHEST_STARS, chestReward, LABEL_WEIGHT, THEMES } from "../../src/engine/chests";
import { MAX_LIVES, REFILL_MS } from "../../src/engine/lives";
import { THEME_PALETTES } from "../../src/ui/boardview";

const here = new URL("./", import.meta.url);
const self = readFileSync(new URL("./build-data.ts", here), "utf8");
mkdirSync(new URL("./out/", here), { recursive: true });
const write = (name: string, rows: object[], input: string) =>
  writeFileSync(
    new URL(`./out/${name}.json`, here),
    JSON.stringify({ rows, meta: [{ label: "build-data.ts", value: self, type: "code", lang: "typescript" }, { label: "Input", value: input }] }),
  );

// Levels: design data + simulated win and 3-star rates.
const N = 600;
const levels = (LEVELS as Puzzle[]).map((p, i) => {
  const L = i + 1;
  let rng = 1234 + L * 7919, win = 0, three = 0;
  for (let k = 0; k < N; k++) {
    const r = playout(p, rng);
    rng = r.rng;
    if (r.won) {
      win++;
      if (p.tidy ? r.left <= p.tidy[0] : r.moves <= p.par) three++;
    }
  }
  const plan = levelPlan(L);
  const label = labelOf(L);
  return {
    level: L,
    world: Math.floor((L - 1) / LEVELS_PER_WORLD) + 1,
    world_name: worldOf(L).name,
    role: slotOf(L),
    label: label === "hard" ? "Hard" : label === "superhard" ? "Super Hard" : "Normal",
    goal: p.goals.map(goalText).join(" + "),
    board: `${Math.round(Math.sqrt(p.board.length))}×${Math.round(Math.sqrt(p.board.length))}`,
    par: p.par,
    tiles: p.queue.length,
    win_pct: Math.round((win / N) * 1000) / 10,
    three_star_pct: Math.round((three / N) * 1000) / 10,
    target_win_pct: Math.round(plan.target * 100),
  };
});
write("levels", levels, "src/engine/levels.json, src/engine/journey.ts; 600 simulated tries per level");

// Rewards: chest cycle and economy settings.
write(
  "chests",
  Array.from({ length: 12 }, (_, k) => {
    const r = chestReward(k + 1);
    return { chest: k + 1, hints: r.hints, hearts: r.hearts, theme: r.theme ? THEME_PALETTES[r.theme].name : "" };
  }),
  "src/engine/chests.ts",
);
write(
  "economy",
  [
    { setting: "Stars per chest", value: CHEST_STARS, unit: "stars" },
    { setting: "Hard level star weight", value: LABEL_WEIGHT.hard, unit: "×" },
    { setting: "Super Hard level star weight", value: LABEL_WEIGHT.superhard, unit: "×" },
    { setting: "Max hearts", value: MAX_LIVES, unit: "hearts" },
    { setting: "Heart refill", value: REFILL_MS / 60000, unit: "minutes" },
    { setting: "Hearts per rewarded ad", value: 1, unit: "hearts" },
  ],
  "src/engine/chests.ts, src/engine/lives.ts",
);

// Themes: how far apart neighbouring tile colours are (CIE76 ΔE; under 14 is hard to tell apart at a glance).
function lab(h: string) {
  const n = parseInt(h.slice(1), 16);
  const f = (c: number) => ((c /= 255) > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f);
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const X = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, Y = r * 0.2126 + g * 0.7152 + b * 0.0722, Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))];
}
const dE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
write(
  "themes",
  THEMES.map((id, i) => {
    const c = THEME_PALETTES[id].colors;
    const diffs = c.slice(0, 9).map((x, k) => dE(x, c[k + 1]));
    const close = diffs.flatMap((d, k) => (d < 14 ? [`${k + 1}–${k + 2}`] : []));
    return {
      theme: THEME_PALETTES[id].name,
      unlocks: i === 0 ? "Start" : `Chest ${i * 2}`,
      closest_pair_difference: Math.round(Math.min(...diffs)),
      too_alike: close.join(", "),
      colors: c.join(" "),
    };
  }),
  "src/ui/boardview.ts THEME_PALETTES; colour difference CIE76 ΔE",
);

// Endless balance from the simulator.
const sim = readFileSync("/tmp/sim_now.txt", "utf8");
const endless = ["casual", "good"].map((who) => {
  const block = sim.slice(sim.indexOf(`${who}:`)).split(/\n(?=\w+:)/)[0];
  const num = (re: RegExp) => Number(block.match(re)?.[1] ?? NaN);
  const [p10, p50, p90] = (block.match(/p10\/p50\/p90 (\d+)\/(\d+)\/(\d+)/) ?? []).slice(1).map(Number);
  return {
    player: who === "casual" ? "Casual bot" : "Good bot",
    moves_p10: p10,
    moves_median: p50,
    moves_p90: p90,
    minutes_median: Math.round((p50 * 2.5) / 6) / 10,
    avg_score: num(/avg score (\d+)/),
    rush_end_pct: num(/Rush (\d+)%/),
    rocks_dropped: num(/rocks dropped ([\d.]+)/),
    fevers: num(/Fever: ([\d.]+) per game/),
    supernovas: num(/Supernovas ([\d.]+)/),
  };
});
write("endless", endless, "npm run sim 300 (scripts/simulate.ts); minutes assume 2.5 s per move");

// Activity: recent changes and the roadmap.
const log = execSync("git log --since=2026-12-01 --pretty=%ad%x09%s --date=short", { encoding: "utf8" })
  .trim()
  .split("\n")
  .map((l) => {
    const [date, change] = l.split("\t");
    return { date, change };
  });
write("changes", log, "git log of the chain-grid repository since 1 Dec 2026");
let milestone = "";
const roadmap = readFileSync("ROADMAP.md", "utf8")
  .split("\n")
  .flatMap((l) => {
    const m = l.match(/^## (.+)/);
    if (m) milestone = m[1].replace(/\s*\(.*\)$/, "");
    const it = l.match(/^- \[( |x)\] (.+)/);
    return it && milestone !== "Later" ? [{ milestone, item: it[2].replace(/`/g, ""), done: it[1] === "x" ? "Done" : "Open" }] : [];
  });
write("roadmap", roadmap, "ROADMAP.md");

// What the game would report once analytics is connected.
const WHAT: Record<string, string> = {
  game_start: "An Endless game starts",
  move: "A tile is placed in Endless",
  phase: "Endless enters a new wave phase",
  tile_unlocked: "A player makes a new biggest tile",
  game_over: "An Endless game ends (score, moves, wave)",
  undo_ad_completed: "A rewarded ad for undo was watched",
  hint_ad_completed: "A rewarded ad for a hint was watched",
  share_clicked: "A result was copied to share",
  tutorial_done: "The tutorial was finished",
  board_grew: "The Endless board grew",
  perk_chosen: "A perk was picked",
  tool_ready: "A tool charged up",
  tool_used: "A tool was used",
  supernova: "A Supernova was fired",
  puzzle_start: "A Daily puzzle attempt starts",
  puzzle_solved: "The Daily puzzle was solved",
  puzzle_failed: "A Daily puzzle attempt failed",
  fever: "Fever started",
  level_start: "A Journey level attempt starts",
  level_failed: "A Journey level attempt failed",
  level_complete: "A Journey level was completed (stars, moves)",
  world_complete: "A Journey world was completed",
  chest_opened: "A star chest was opened",
  heart_ad_completed: "A rewarded ad for a heart was watched",
};
const events = [...readFileSync("src/ui/analytics.ts", "utf8").matchAll(/name: "([a-z_]+)"/g)].map((m) => ({
  event: m[1],
  what_it_tells: WHAT[m[1]] ?? "",
  collected: "Not yet",
}));
write("events", events, "src/ui/analytics.ts (track() currently sends nothing)");
console.log(`dashboard data: ${levels.length} levels, ${log.length} changes, ${roadmap.length} roadmap items, ${events.length} events`);
