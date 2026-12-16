/**
 * Difficulty report for Journey levels, measured with the real engine.
 * Run: npm run difficulty [-- from to]   (default: levels 1 to 30)
 *
 * For each level:
 *   win   share of attempts a good-but-not-perfect player wins at all (any stars)
 *   3star share of attempts that win within par
 *   safe  share of possible first moves after which 3 stars are still reachable
 *         (low = the level punishes the very first tap)
 *   target the win rate the level was designed for (journey.ts)
 * The simulated player mirrors the one in scripts/levelgen/levelgen.c: it prefers merges, smashing rocks and
 * finishing goals, keeps equal tiles together, and has noise so it is good, not perfect.
 */
import { isRock, placeAndResolve, ROCK, ROCK2, VOID, type Board } from "../src/engine/board";
import { LEVELS_PER_WORLD, levelPlan, slotOf } from "../src/engine/journey";
import { advanceTally, markGoals, solve, tilesOn, type Puzzle } from "../src/engine/puzzle";
import { nextRandom, type RngState } from "../src/engine/rng";
import LEVELS from "../src/engine/levels.json";

const levels = LEVELS as Puzzle[];

export function playout(p: Puzzle, rng: RngState): { won: boolean; moves: number; left: number; rng: RngState } {
  // Mirror of the C builder's simulated player (scripts/levelgen/levelgen.c, playout), new goals included.
  let board: Board = p.board.slice();
  let done = p.goals.map(() => false);
  let tally = p.goals.map(() => 0);
  const glow = p.glow ?? [];
  const n = Math.round(Math.sqrt(board.length));
  const nbrs = (i: number) => {
    const r = Math.floor(i / n), c = i % n, out: number[] = [];
    if (r > 0) out.push(i - n);
    if (r < n - 1) out.push(i + n);
    if (c > 0) out.push(i - 1);
    if (c < n - 1) out.push(i + 1);
    return out;
  };
  const hits = (b: Board) => b.reduce((k, v) => k + (v === ROCK ? 1 : v === ROCK2 ? 2 : 0), 0);
  const bits = (x: number) => { let k = 0; for (; x; x &= x - 1) k++; return k; };
  const rocksGoal = p.goals.some((g) => g.kind === "rocks");
  // Long levels (p.view set): a steadier player that keeps equal numbers together (as in the C builder).
  const long = p.view !== undefined;
  const noise = long ? 12 : 22;
  for (let d = 0; d < p.queue.length; d++) {
    const tile = p.queue[d];
    let best = -Infinity, bestAt = -1;
    for (let at = 0; at < board.length; at++) {
      if (board[at] !== 0) continue;
      const r = placeAndResolve(board, at, tile);
      const t = advanceTally(p.goals, tally, r.steps, glow);
      const nd = markGoals(p.goals, done, r.board, r.steps, t, glow.length);
      const smashed = hits(board) - hits(r.board);
      let s = 60 * r.steps.length + 25 * smashed + 300 * nd.filter((x, i) => x && !done[i]).length;
      p.goals.forEach((g, i) => {
        if (g.kind === "glow") s += 30 * (bits(t[i]) - bits(tally[i]));
        if (g.kind === "order") s += 50 * (t[i] - tally[i]);
        if (g.kind === "clear" && !done[i]) s -= 30 * tilesOn(r.board);
        if (g.kind === "make" && r.steps.length) s += 6 * Math.max(...r.steps.map((st) => st.to));
      });
      let same = 0, rockn = 0, occ = 0;
      for (const k of nbrs(at)) {
        const v = board[k];
        same += v === tile ? 1 : 0;
        rockn += isRock(v) ? 1 : 0;
        occ += v !== 0 && v !== VOID ? 1 : 0;
      }
      if (!r.steps.length) s += 14 * same + 4 * occ;
      if (long) {
        if (!r.steps.length && !same) s -= 18;
        if (r.steps.length) s += 10 * nbrs(at).filter((k) => r.board[k] === r.board[at]).length;
        s += 2 * r.board.filter((v) => v === 0).length;
      }
      if (rocksGoal) s += 6 * rockn;
      if (!r.board.includes(0) && !nd.every(Boolean)) s -= 500;
      let u: number;
      [u, rng] = nextRandom(rng);
      s += -Math.log(-Math.log(Math.max(u, 1e-12))) * noise;
      if (s > best) [best, bestAt] = [s, at];
    }
    if (bestAt < 0) return { won: false, moves: d, left: tilesOn(board), rng };
    const r = placeAndResolve(board, bestAt, tile);
    tally = advanceTally(p.goals, tally, r.steps, glow);
    done = markGoals(p.goals, done, r.board, r.steps, tally, glow.length);
    board = r.board;
    if (done.every(Boolean)) return { won: true, moves: d + 1, left: tilesOn(board), rng };
    if (!board.includes(0)) return { won: false, moves: d + 1, left: tilesOn(board), rng };
  }
  return { won: false, moves: p.queue.length, left: tilesOn(board), rng };
}

export interface Measure {
  level: number;
  slot: string;
  par: number;
  win: number;
  star3: number;
  safe: number;
  target: number;
}

export function measure(level: number, p: Puzzle = levels[level - 1], tries = 1000): Measure {
  let rng: RngState = level * 7919;
  let wins = 0, threes = 0;
  for (let t = 0; t < tries; t++) {
    const r = playout(p, rng);
    rng = r.rng;
    if (r.won) wins++;
    if (r.won && (p.tidy ? r.left <= p.tidy[0] : r.moves <= p.par)) threes++;
  }
  // First-move forgiveness: after each possible first tap, can par still be reached?
  const firsts = p.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  let safe = 0;
  for (const at of firsts) {
    const r = placeAndResolve(p.board, at, p.queue[0]);
    const glow = p.glow ?? [];
    const tally = advanceTally(p.goals, p.goals.map(() => 0), r.steps, glow);
    const done = markGoals(p.goals, p.goals.map(() => false), r.board, r.steps, tally, glow.length);
    if (done.every(Boolean)) { safe++; continue; }
    if (solve(r.board, p.queue.slice(0, p.par), p.goals, 1, 200, done, tally, glow)) safe++;
  }
  return { level, slot: slotOf(level), par: p.par, win: wins / tries, star3: threes / tries, safe: safe / firsts.length, target: levelPlan(level).target };
}

if (!process.env.VITEST) {
  const from = Number(process.argv[2] ?? 1), to = Number(process.argv[3] ?? 30);
  const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
  console.log("level slot       par   win  3star  safe  target");
  for (let L = from; L <= to; L++) {
    const m = measure(L);
    const flag = Math.abs(m.win - m.target) > 0.12 ? "  <- off target" : "";
    console.log(`${String(L).padStart(5)} ${m.slot.padEnd(10)} ${String(m.par).padStart(3)} ${pct(m.win)} ${pct(m.star3)} ${pct(m.safe)} ${pct(m.target)}${flag}`);
    if (L % LEVELS_PER_WORLD === 0) console.log("");
  }
}
