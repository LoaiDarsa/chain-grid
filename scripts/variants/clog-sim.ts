/**
 * Dec 18 study (Loai: "everyone stops at the same score; big tiles fill the board; no progress").
 * Three bots play today's rules and candidate fixes:
 *  casual  - picks what scores now, lots of noise (a new player)
 *  medium  - keeps the board open and the big tile in a corner, no look-ahead
 *  expert  - 2048 corner-snake strategy, looks two swipes ahead (sees only the next tile; assumes a 1 after)
 */
import { nextRandom } from "../../src/engine/rng";
import { DIRS, newSwipeGame, swipe, type SwipeRules, type SwipeState, type SwipeResult } from "./swipe-x";

const empties = (s: SwipeState) => s.cells.reduce((k, c) => k + (c ? 0 : 1), 0);
function snake(n: number) {
  // weights grow along a snake ending in the bottom-left corner
  const w: number[] = Array(n * n).fill(0);
  let k = 0;
  for (let r = 0; r < n; r++) {
    const row = n - 1 - r;
    for (let c = 0; c < n; c++) w[row * n + (r % 2 === 0 ? c : n - 1 - c)] = n * n - k++;
  }
  return w;
}
const SNAKES = new Map<number, number[][]>();
function snakes(n: number) {
  if (!SNAKES.has(n)) {
    const base = snake(n), all: number[][] = [];
    const rot = (w: number[]) => w.map((_, i) => w[(n - 1 - (i % n)) * n + Math.floor(i / n)]);
    const flip = (w: number[]) => w.map((_, i) => w[Math.floor(i / n) * n + (n - 1 - (i % n))]);
    let w = base;
    for (let k = 0; k < 4; k++) { all.push(w, flip(w)); w = rot(w); }
    SNAKES.set(n, all);
  }
  return SNAKES.get(n)!;
}
function evalExpert(s: SwipeState) {
  if (s.over) return -1e12;
  const n = s.rules.size;
  let best = -Infinity;
  for (const w of snakes(n)) {
    let v = 0;
    for (let i = 0; i < n * n; i++) { const t = s.cells[i]; if (t) v += w[i] * Math.pow(3, t.v); }
    best = Math.max(best, v);
  }
  return best + empties(s) * Math.pow(3, Math.max(1, s.top - 2)) * 2;
}
type Bot = (s: SwipeState, rng: number) => [SwipeResult | null, number];
const casual: Bot = (s, rng) => {
  let best = -Infinity, pick: SwipeResult | null = null;
  for (const d of DIRS) { const r = swipe(s, d); if (!r) continue; let u: number; [u, rng] = nextRandom(rng);
    const v = r.points + 6 * empties(r.state) + 60 * u; if (v > best) [best, pick] = [v, r]; }
  return [pick, rng];
};
const medium: Bot = (s, rng) => {
  let best = -Infinity, pick: SwipeResult | null = null;
  for (const d of DIRS) { const r = swipe(s, d); if (!r) continue; let u: number; [u, rng] = nextRandom(rng);
    const n = r.state.rules.size;
    const corner = [0, n - 1, n * (n - 1), n * n - 1].some((i) => r.state.cells[i]?.v === r.state.top) ? 1 : 0;
    const v = r.points * 0.3 + 14 * empties(r.state) + 40 * corner - (r.state.over ? 1e6 : 0) + 15 * u; if (v > best) [best, pick] = [v, r]; }
  return [pick, rng];
};
const expert: Bot = (s, rng) => {
  let best = -Infinity, pick: SwipeResult | null = null;
  for (const d of DIRS) { const r = swipe(s, d); if (!r) continue;
    let ahead = -Infinity; const peek = { ...r.state, next: Math.min(r.state.next, 1) };
    for (const d2 of DIRS) { const r2 = swipe(peek, d2); if (r2) ahead = Math.max(ahead, evalExpert(r2.state)); }
    const v = ahead === -Infinity ? evalExpert(r.state) : ahead; if (v > best) [best, pick] = [v, r]; }
  return [pick, rng];
};

function play(rules: SwipeRules, bot: Bot, seed: number, cap: number) {
  let s = newSwipeGame(seed, rules), rng = seed ^ 0x5bd1e995;
  while (!s.over && s.moves < cap) { let r: SwipeResult | null; [r, rng] = bot(s, rng); if (!r) break; s = r.state; }
  const orphans = s.cells.filter((c) => c && c.v < 1 + (rules.ramp ? Math.min(rules.rampMax ?? 99, Math.floor(s.moves / rules.ramp)) : 0)).length;
  const big = s.cells.filter((c) => c && c.v >= s.top - 3).length;
  return { orphans, swipes: s.moves, score: s.score, top: s.top, cashed: s.cashed ?? 0, bigShare: big / s.cells.length, capped: s.moves >= cap };
}
const q = (a: number[], p: number) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const base: SwipeRules = { size: 4, bag: [6, 4, 2], start: 3, chains: true };
const VARIANTS: [string, SwipeRules][] = [
  ["Today (bag 1s/2s/3s)", base],
  ["2048-like bag (90% 1s)", { ...base, bag: [9, 1] }],
  ["No 3s (bag 6/4)", { ...base, bag: [6, 4] }],
  ["Threes bonus (top>=6, 1 in 12)", { ...base, bonusFrom: 6, bonusEvery: 12, bonusGap: 3 }],
  ["Rising bag (+1 every 60)", { ...base, ramp: 60, rampMax: 3 }],
  ["Cash in at 8", { ...base, cashOut: 8 }],
  ["Rising bag + raise leftovers", { ...base, ramp: 60, rampMax: 3, lift: "raise" }],
  ["Rising bag + clear leftovers", { ...base, ramp: 60, rampMax: 3, lift: "clear" }],
  ["Rising every 80 + clear", { ...base, ramp: 80, rampMax: 3, lift: "clear" }],
  ["Rising every 40 + clear", { ...base, ramp: 40, rampMax: 4, lift: "clear" }],
  ["Grow to 5x5 at first 7", { ...base, growAt: 7 }],
];
const only = process.argv[2];
const GAMES = { casual: 200, medium: 200, expert: 40 } as const;
const CAP = 1500;
for (const [name, rules] of VARIANTS) {
  if (only && !name.startsWith(only)) continue;
  const line: string[] = [name.padEnd(32)];
  const med: Record<string, number> = {};
  for (const [who, bot] of [["casual", casual], ["medium", medium], ["expert", expert]] as const) {
    const g = Array.from({ length: GAMES[who] }, (_, i) => play(rules, bot, 5000 + i, CAP));
    const sc = g.map((x) => x.score), sw = g.map((x) => x.swipes);
    med[who] = q(sc, 0.5);
    line.push(`${who}: ${String(q(sw, 0.5)).padStart(4)} sw ${String(q(sc, 0.5)).padStart(7)} pts top ${q(g.map((x) => x.top), 0.5)}${g.some((x) => x.capped) ? ` (${g.filter((x) => x.capped).length} capped)` : ""}${rules.cashOut ? ` cash ${q(g.map((x) => x.cashed), 0.5)}` : ""}${rules.ramp ? ` stranded ${(g.reduce((a, x) => a + x.orphans, 0) / g.length).toFixed(1)}` : ""}`);
  }
  line.push(`expert/casual x${(med.expert / med.casual).toFixed(1)}  medium/casual x${(med.medium / med.casual).toFixed(1)}`);
  console.log(line.join(" | "));
}
