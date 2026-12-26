/**
 * Builds the data files for the Chain Grid dashboard (a private claude.ai Data artifact).
 * Run: npm run dashboard   → tools/dashboard/out/*.json, then upload them to the dashboard and point its datasets at them.
 *
 * Every file is {rows, meta}; meta carries this script so readers can see how each number was made.
 * Real finished games are counted in the database (table game_stats) since Dec 25; the numbers here come from bots:
 *  - casual: picks the swipe that scores most right now, with a lot of noise (roughly a new player);
 *  - careful: looks two swipes ahead, keeps the biggest tile in a corner and the board open.
 * The free game's numbers come from the balance lab (scripts/balance/lab.c), whose players also have a reaction time.
 */
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { nextRandom } from "../../src/engine/rng";
import { DAILY_RULES, DIRS, newSwipeGame, swipe, SWIPE_RULES, type SwipeResult, type SwipeState } from "../../src/engine/swipe";
import { chainLength, dailyNumber, dailySeed, dailyStars, STAR_LINES } from "../../src/engine/swipe-daily";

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
const careful: Bot = (s, rng) => {
  const value = (t: SwipeState, pts: number) =>
    pts * 0.2 + 40 * t.top + 10 * empties(t) + ([0, 3, 12, 15].some((i) => t.cells[i]?.v === t.top) ? 15 : 0) - (t.over ? 1e5 : 0);
  let best = -Infinity, pick: SwipeResult | null = null;
  for (const d of DIRS) {
    const r = swipe(s, d);
    if (!r) continue;
    let ahead = -Infinity;
    for (const d2 of DIRS) {
      const r2 = swipe(r.state, d2);
      if (r2) ahead = Math.max(ahead, value(r2.state, r2.points));
    }
    const v = ahead === -Infinity ? value(r.state, r.points) : 0.4 * value(r.state, r.points) + 0.6 * ahead;
    if (v > best) [best, pick] = [v, r];
  }
  return [pick, rng];
};

function play(bot: Bot, seed: number, rules = SWIPE_RULES, limit = 1500) {
  let s = newSwipeGame(seed, rules), rng = seed ^ 0x5bd1e995;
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

// Free game balance, from the balance lab: players with a reaction time, who miss beats and play worse under pressure.
const GAMES = 1000;
execSync("gcc -O3 -march=native -o /tmp/cg-lab scripts/balance/lab.c -lm");
const w = SWIPE_RULES.waves!;
const g = SWIPE_RULES.gifts!;
const rules = `len=${w.calm},${w.build},${w.rush},${w.breather} grow=${w.grow!.calm},${w.grow!.rush},${w.grow!.waves} giftChain=${g.hammer} giftKind=1 bombChain=${g.bomb} bombKind=2 tap=3 buildFrom=${w.buildFrom} buildTo=${w.buildTo} rushBeat=${w.rushBeat} faster=${w.faster} fastest=${w.fastest} levelMax=1000 bag=${SWIPE_RULES.bag.join(",")} smash=5 rockCap=${SWIPE_RULES.rocks!.max} rushExtra=${w.extraEvery} maxDrops=1`;
const lab = execSync(`/tmp/cg-lab games=${GAMES} csv=1 ${rules}`, { encoding: "utf8" }).trim().split("\n").map((l) => l.split(","));
const share = (bot: Bot) => {
  const g = Array.from({ length: 100 }, (_, i) => play(bot, 1000 + i, SWIPE_RULES, 150)), n = g.reduce((a, x) => a + x.swipes, 0);
  return [g.reduce((a, x) => a + x.merges, 0), g.reduce((a, x) => a + x.chains, 0)].map((k) => Math.round((100 * k) / n));
};
const balance = ([["Casual bot", "casual", casual], ["Careful bot", "good", careful]] as const).map(([player, who, bot]) => {
  const c = lab.find((x) => x[0] === who)!, [merge_pct, chain_pct] = share(bot);
  return {
    player, games: GAMES, swipes_p10: +c[19], swipes_median: +c[20], swipes_p90: +c[21], minutes_median: Math.round(+c[3] * 10) / 10,
    merge_pct, chain_pct, longest_chain: +c[22], top_tile_median: +c[10], score_median: +c[7],
  };
});
write("balance", balance, `scripts/balance/lab.c with the rules in src/engine/swipe.ts; ${GAMES} free games per player; time from a reaction-time model`);

// The Daily for the next 14 days: how each bot would do against the fixed star lines.
const today = new Date();
const daily = Array.from({ length: 14 }, (_, k) => {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + k);
  const c = play(casual, dailySeed(date), DAILY_RULES);
  const f = play(careful, dailySeed(date), DAILY_RULES);
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return {
    date: iso,
    daily: dailyNumber(date),
    weekday: date.toLocaleDateString("en-US", { weekday: "short" }),
    difficulty: "Same every day",
    star1: STAR_LINES[0],
    star2: STAR_LINES[1],
    star3: STAR_LINES[2],
    casual_score: c.score,
    casual_stars: dailyStars(c.score),
    careful_score: f.score,
    careful_stars: dailyStars(f.score),
  };
});
write("daily", daily, `src/engine/swipe-daily.ts; the Daily from ${daily[0].date} for 14 days; each bot plays it once, until stuck`);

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

// What the game reports (src/online.ts sendStats → table game_stats): one row per finished game, nothing about who played.
const events = [
  { event: "mode, rules", what_it_tells: "Free game or Daily, and under which version of the rules" },
  { event: "score, top, swipes", what_it_tells: "How far people get, to compare with the balance lab" },
  { event: "drops", what_it_tells: "Missed beats: is the rush too fast?" },
  { event: "seconds", what_it_tells: "How long a game really lasts" },
  { event: "game_no", what_it_tells: "The 1st, 2nd, 3rd ... finished game on that device: do people play again?" },
  { event: "days_since", what_it_tells: "Days since that device's first game: do people come back?" },
].map((e) => ({ ...e, collected: "Yes, since Dec 25" }));
write("events", events, "src/online.ts sendStats(), table game_stats");
console.log(`dashboard data: ${balance.length} bots, ${daily.length} days, ${log.length} changes, ${roadmap.length} roadmap items, ${events.length} events`);
console.log(JSON.stringify(balance, null, 1));
console.log(daily.map((d) => `${d.date} ${d.weekday} lines ${d.star1}/${d.star2}/${d.star3} casual ${d.casual_score} (${d.casual_stars}★) careful ${d.careful_score} (${d.careful_stars}★)`).join("\n"));
