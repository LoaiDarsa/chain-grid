/**
 * Builds the Journey: hand-made (guided) levels + long levels made by the C level builder
 * (scripts/levelgen/levelgen.c, "F" mode), then checks every level with the real engine
 * and writes src/engine/levels.json. Run: npm run levels
 * Only some levels: LEVELS=1-50 npm run levels (the others are kept from levels.json).
 *
 * Long levels (Dec 15, after testers found the short puzzles boring and the goals confusing):
 * a composed start board, a fair bag of tiles (same deal every replay), one goal, a move limit, and only the
 * next 3 tiles shown. Star limits come from how the simulated player actually did on the level.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ROCK, ROCK2, VOID } from "../src/engine/board";
import { HANDMADE } from "../src/engine/handmade";
import { labelOf, levelPlan, slotOf, TOTAL_LEVELS, worldOf } from "../src/engine/journey";
import { goalsText, puzzleMove, solve, startPuzzle, type Puzzle, type PuzzleGoal } from "../src/engine/puzzle";

/** Tiles shown ahead in Journey levels (the current one included). */
const VIEW = 3;

const dir = new URL("./levelgen/", import.meta.url).pathname;
const bin = "/tmp/chain-grid-levelgen";
execFileSync("gcc", ["-O3", "-march=native", "-o", bin, `${dir}levelgen.c`, "-lm"], { stdio: "inherit" });

const tierOf = (level: number): 0 | 1 | 2 => {
  const s = slotOf(level);
  return s === "hard" || s === "superhard" ? 2 : s === "medium" ? 1 : 0;
};

function fromPicture(rows: string[]): number[] {
  return rows.join("").split("").map((ch) => (ch === "." ? 0 : ch === "#" ? ROCK : ch === "@" ? ROCK2 : ch === "x" ? VOID : Number(ch)));
}
const glowCells = (rows?: string[]) => (rows ? rows.join("").split("").flatMap((ch, i) => (ch === "*" ? [i] : [])) : undefined);

const [lo, hi] = (process.env.LEVELS ?? `1-${TOTAL_LEVELS}`).split("-").map(Number);
const inRange = (L: number) => L >= lo && L <= hi;
const jsonPath = new URL("../src/engine/levels.json", import.meta.url);
const reportPath = new URL("./levelgen/report.tsv", import.meta.url);
const kept: Puzzle[] = existsSync(jsonPath) ? JSON.parse(readFileSync(jsonPath, "utf8")) : [];
const keptReport = existsSync(reportPath) ? readFileSync(reportPath, "utf8").split("\n").slice(1).filter((l) => l && !inRange(parseInt(l))) : [];

/** Check a level with the real engine: its known line wins within the 3-star limit, and the limits are in order. */
function verify(level: number, p: Puzzle): Puzzle {
  let st = startPuzzle(p);
  for (const c of p.solution) {
    const r = puzzleMove(st, c);
    if (!r) throw new Error(`level ${level}: solution move on a full square`);
    st = r.state;
  }
  if (!st.solved) throw new Error(`level ${level}: solution does not win`);
  if (p.solution.length > p.par) throw new Error(`level ${level}: solution ${p.solution.length} longer than the 3-star limit ${p.par}`);
  const star2 = p.star2 ?? p.par + 2;
  if (!(p.par < star2 && star2 <= p.queue.length)) throw new Error(`level ${level}: star limits out of order (${p.par}, ${star2}, ${p.queue.length})`);
  if (solve(p.board, p.queue.slice(0, 1), p.goals, 0, 50, undefined, undefined, p.glow ?? [])) throw new Error(`level ${level}: won in one move`);
  return p;
}

const levels: Puzzle[] = [];
const report: string[] = [...keptReport];
for (let L = 1; L <= TOTAL_LEVELS; L++) if (!inRange(L) && kept[L - 1]) levels[L - 1] = kept[L - 1];
for (const h of HANDMADE.filter((x) => inRange(x.level))) {
  const board = fromPicture(h.picture);
  const glow = glowCells(h.glow);
  // a guided level's solution is its guide
  const solution = h.guide ? h.guide.map((g) => g.at) : solve(board, h.queue, h.goals, 0, 400, undefined, undefined, glow ?? []);
  if (!solution) throw new Error(`hand-made level ${h.level} is not solvable`);
  levels[h.level - 1] = verify(h.level, {
    seed: h.level,
    tier: tierOf(h.level),
    board,
    queue: h.queue,
    goals: h.goals,
    par: solution.length,
    star2: solution.length + 2,
    solution,
    label: labelOf(h.level),
    view: VIEW,
    ...(glow ? { glow } : {}),
    ...(h.guide ? { guide: h.guide } : {}),
  });
  report.push(`${h.level}\thand-made${h.guide ? " (guided)" : ""}\tpar ${solution.length}\t\t${goalsText(h.goals)}\t${h.lesson}`);
}

// Specs for the builder, split across two processes (two CPU cores).
const GOAL_LETTER: Record<string, string> = { make: "m", rocks: "r", glow: "g" };
const specs: string[] = [];
for (let L = 1; L <= TOTAL_LEVELS; L++) {
  if (!inRange(L) || HANDMADE.some((h) => h.level === L)) continue;
  const p = levelPlan(L);
  specs.push(
    ["F", L, p.size, GOAL_LETTER[p.kinds[0]], p.tile[0], p.tile[1], p.moves[0], p.moves[1], ...p.bag, p.pairs, p.maxBoard, p.rocks, p.rock2, p.shape, p.sym, p.mask, p.target.toFixed(3), p.target3.toFixed(3), p.seed].join(" "),
  );
}
const t0 = performance.now();
const run = (lines: string[]) =>
  new Promise<string>((resolve, reject) => {
    const proc = spawn(bin);
    let out = "";
    let n = 0;
    proc.stdout.on("data", (d) => {
      out += d;
      const done = out.split("\n").length - 1;
      if (done !== n) {
        n = done;
        if (n % 20 === 0) console.log(`  ${n}/${lines.length} levels (${Math.round((performance.now() - t0) / 1000)}s)`);
      }
    });
    proc.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`levelgen exited ${code}`))));
    proc.stdin.end(lines.join("\n") + "\n");
  });
const outputs = await Promise.all([run(specs.filter((_, i) => i % 2 === 0)), run(specs.filter((_, i) => i % 2 === 1))]);

const GOAL = ["rocks", "make", "chain", "clear", "glow", "order"] as const;
const SYM_NAME = ["mirror ↔", "mirror ↕", "half turn", "diagonal ⟍", "diagonal ⟋", "no mirror"];
for (const line of outputs.join("").split("\n").filter(Boolean)) {
  if (line.includes("FAIL")) throw new Error(`builder found no level for: ${line}`);
  const [head, boardTxt, queueTxt, solTxt, glowTxt] = line.split(" | ");
  const [, L, par, star2, win, win3, sym, g] = head.split(" ");
  const level = Number(L);
  const [k, v] = g.split(":").map(Number);
  const kind = GOAL[k];
  const goal: PuzzleGoal = kind === "make" ? { kind, tile: v } : kind === "glow" ? { kind: "glow" } : { kind: "rocks" };
  const glow = glowTxt && glowTxt.trim() !== "-" ? glowTxt.trim().split(",").map(Number) : undefined;
  const p: Puzzle = {
    seed: levelPlan(level).seed,
    tier: tierOf(level),
    board: boardTxt.trim().split(",").map(Number),
    queue: queueTxt.trim().split(",").map(Number),
    goals: [goal],
    par: Number(par),
    star2: Number(star2),
    solution: solTxt.trim().split(",").map(Number),
    label: labelOf(level),
    view: VIEW,
    ...(glow ? { glow } : {}),
  };
  levels[level - 1] = verify(level, p);
  report.push(
    `${level}\t${slotOf(level)}\t${p.queue.length} moves, 3★ ≤ ${par}, 2★ ≤ ${star2}\twin ${Math.round(Number(win) * 100)}%, 3 stars ${Math.round(Number(win3) * 100)}%\t${goalsText([goal])}\t${SYM_NAME[Number(sym)]}\t${worldOf(level).name}`,
  );
}

for (let L = 1; L <= TOTAL_LEVELS; L++) if (!levels[L - 1]) throw new Error(`level ${L} missing`);
writeFileSync(jsonPath, JSON.stringify(levels));
report.sort((a, b) => parseInt(a) - parseInt(b));
writeFileSync(reportPath, "level\tslot\tmoves and stars\tsimulated win / 3 stars\tgoal\tpattern\tworld\n" + report.join("\n") + "\n");
console.log(`done: ${TOTAL_LEVELS} levels in ${Math.round((performance.now() - t0) / 1000)}s, all verified (report: scripts/levelgen/report.tsv)`);
