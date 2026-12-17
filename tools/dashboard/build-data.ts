/**
 * Builds the data files for the Chain Grid dashboard (a private claude.ai Data artifact).
 * Run: npm run dashboard   → tools/dashboard/out/*.json, then upload them to the dashboard and point its datasets at them.
 *
 * Every file is {rows, meta}; meta carries this script so readers can see how each number was made.
 * There is no real player data yet: the game's analytics hook sends nothing anywhere. All player numbers come from bots:
 *  - casual: picks the swipe that scores most right now, with a lot of noise (roughly a new player);
 *  - careful: looks two swipes ahead, keeps the biggest tile in a corner and the board open (the Daily's "tidy" bot).
 */
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { nextRandom } from "../../src/engine/rng";
import { DIRS, newSwipeGame, swipe, type SwipeResult, type SwipeState } from "../../src/engine/swipe";
import { botMove, chainLength, DAILY_SWIPES, dailyLines, dailyNumber, dailyPar, dailySeed, dailyStars, TIER_NAMES, tierFor } from "../../src/engine/swipe-daily";

const SECONDS_PER_SWIPE = 1.5; // assumed: about 0.4 s of animation plus a second to decide
const here = new URL("./", import.meta.url);
const self = readFileSync(new URL("./build-data.ts", here), "utf8");
mkdirSync(new URL("./out/", here), { recursive: true });
const write = (name: string, rows: object[], input: string) =>
  writeFileSync(
    new URL(`./out/${name}.json`, here),
    JSON.stringify({ rows, meta: [{ label: "build-data.ts", value: self, type: "code", lang: "typescript" }, { label: "Input", value: input }] }),
  );

type Bot = (s: SwipeState, rng: number) => [SwipeResult | null, number];
const empties = (s: SwipeState) => s.cells.filter((c) => !c).length;
const casual: Bot = (s, rng) => {
  let best = -Infinity, pick: SwipeResult | null = null;
  for (const d of DIRS) {
    const r = swipe(s, d);
    if (!r) continue;
    let u: number;
    [u, rng] = nextRandom(rng);
    const v = r.points + 6 * empties(r.state) + 60 * u;
    if (v > best) [best, pick] = [v, r];
  }
  return [pick, rng];
};
const careful: Bot = (s, rng) => [botMove(s, "tidy"), rng];

function play(bot: Bot, seed: number, limit = 3000) {
  let s = newSwipeGame(seed), rng = seed ^ 0x5bd1e995;
  let merges = 0, chains = 0, longest = 1;
  while (!s.over && s.moves < limit) {
    let r: SwipeResult | null;
    [r, rng] = bot(s, rng);
    if (!r) break;
    if (r.merges.length) merges++;
    if (r.chains.length) chains++;
    longest = Math.max(longest, chainLength(r));
    s = r.state;
  }
  return { swipes: s.moves, score: s.score, top: s.top, merges, chains, longest };
}
const q = (a: number[], p: number) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

// Free game balance: 300 games per bot.
const GAMES = 300;
const balance = (["casual", "careful"] as const).map((who) => {
  const g = Array.from({ length: GAMES }, (_, i) => play(who === "casual" ? casual : careful, 1000 + i));
  const sw = g.map((x) => x.swipes), total = sw.reduce((a, b) => a + b, 0);
  return {
    player: who === "casual" ? "Casual bot" : "Careful bot",
    games: GAMES,
    swipes_p10: q(sw, 0.1),
    swipes_median: q(sw, 0.5),
    swipes_p90: q(sw, 0.9),
    minutes_median: Math.round((q(sw, 0.5) * SECONDS_PER_SWIPE) / 6) / 10,
    merge_pct: Math.round((100 * g.reduce((a, x) => a + x.merges, 0)) / total),
    chain_pct: Math.round((100 * g.reduce((a, x) => a + x.chains, 0)) / total),
    longest_chain: Math.max(...g.map((x) => x.longest)),
    top_tile_median: q(g.map((x) => x.top), 0.5),
    score_median: q(g.map((x) => x.score), 0.5),
  };
});
write("balance", balance, `src/engine/swipe.ts rules; ${GAMES} free games per bot; minutes assume ${SECONDS_PER_SWIPE} s per swipe`);

// The Daily for the next 14 days: star lines and how each bot would do.
const today = new Date();
const daily = Array.from({ length: 14 }, (_, k) => {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + k);
  const lines = dailyLines(date);
  const c = play(casual, dailySeed(date), DAILY_SWIPES);
  const f = play(careful, dailySeed(date), DAILY_SWIPES);
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return {
    date: iso,
    daily: dailyNumber(date),
    weekday: date.toLocaleDateString("en-US", { weekday: "short" }),
    difficulty: TIER_NAMES[tierFor(date)],
    bot_par: dailyPar(date),
    star1: lines[0],
    star2: lines[1],
    star3: lines[2],
    casual_score: c.score,
    casual_stars: dailyStars(c.score, lines),
    careful_score: f.score,
    careful_stars: dailyStars(f.score, lines),
  };
});
write("daily", daily, `src/engine/swipe-daily.ts; the Daily from ${daily[0].date} for 14 days; each bot plays its ${DAILY_SWIPES} swipes once`);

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
  game_start: "A free game or the Daily starts",
  game_over: "A free game ends (score, swipes, biggest tile)",
  daily_start: "The Daily is opened (new or resumed)",
  daily_done: "The Daily is finished (score, stars, biggest tile, best chain)",
  share_clicked: "A result was shared or copied",
};
const events = [...readFileSync("src/ui/analytics.ts", "utf8").matchAll(/name: "([a-z_]+)"/g)].map((m) => ({
  event: m[1],
  what_it_tells: WHAT[m[1]] ?? "",
  collected: "Not yet",
}));
write("events", events, "src/ui/analytics.ts (track() currently sends nothing)");
console.log(`dashboard data: ${balance.length} bots, ${daily.length} days, ${log.length} changes, ${roadmap.length} roadmap items, ${events.length} events`);
console.log(JSON.stringify(balance, null, 1));
console.log(daily.map((d) => `${d.date} ${d.weekday} ${d.difficulty} lines ${d.star1}/${d.star2}/${d.star3} casual ${d.casual_score} (${d.casual_stars}★) careful ${d.careful_score} (${d.careful_stars}★)`).join("\n"));
