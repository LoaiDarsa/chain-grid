/**
 * Builds the Journey: hand-made levels + levels designed by the C level builder
 * (scripts/levelgen/levelgen.c), then checks every level with the real engine
 * and writes src/engine/levels.json. Run: npm run levels
 * Only some levels: LEVELS=1-50 npm run levels (the others are kept from levels.json).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ROCK, ROCK2, VOID } from "../src/engine/board";
import { HANDMADE } from "../src/engine/handmade";
import { labelOf, levelPlan, slotOf, TOTAL_LEVELS, worldOf } from "../src/engine/journey";
import { auditSolution, goalsText, puzzleMove, solve, startPuzzle, type Puzzle, type PuzzleGoal } from "../src/engine/puzzle";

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

/** Check a level with the real engine; fix par if the TS solver finds a shorter line. */
function verify(level: number, p: Puzzle): Puzzle {
  let st = startPuzzle(p);
  for (const c of p.solution) st = puzzleMove(st, c)!.state;
  if (!st.solved || st.step !== p.par) throw new Error(`level ${level}: solution does not solve it in par`);
  const shorter = solve(p.board, p.queue.slice(0, p.par - 1), p.goals, 0, 400, undefined, undefined, p.glow ?? []);
  if (shorter) {
    // A shorter line exists: it becomes par, as long as it follows the design rules too.
    if (auditSolution(p, shorter).parked) throw new Error(`level ${level}: shorter line ${shorter.length} < par ${p.par} has parked tiles`);
    console.log(`  level ${level}: par ${p.par} → ${shorter.length}`);
    return verify(level, { ...p, par: shorter.length, solution: shorter });
  }
  const { parked } = auditSolution(p, p.solution);
  if (parked) throw new Error(`level ${level}: ${parked} parked tiles`);
  return p;
}

const levels: Puzzle[] = [];
const report: string[] = [...keptReport];
for (let L = 1; L <= TOTAL_LEVELS; L++) if (!inRange(L) && kept[L - 1]) levels[L - 1] = kept[L - 1];
const handmade = new Map(HANDMADE.filter((h) => inRange(h.level)).map((h) => [h.level, h]));
for (const h of handmade.values()) {
  const board = fromPicture(h.picture);
  const glow = glowCells(h.glow);
  const solution = solve(board, h.queue, h.goals, 0, 400, undefined, undefined, glow ?? []);
  if (!solution) throw new Error(`hand-made level ${h.level} is not solvable`);
  levels[h.level - 1] = verify(h.level, { seed: h.level, tier: tierOf(h.level), board, queue: h.queue, goals: h.goals, par: solution.length, solution, label: labelOf(h.level), ...(glow ? { glow } : {}) });
  report.push(`${h.level}\thand-made\tpar ${solution.length}\t${goalsText(h.goals)}\t${h.lesson}`);
}

// Specs for the builder, split across two processes (two CPU cores).
const KIND = { rocks: "r", make: "m", chain: "c", clear: "x", glow: "g", order: "o" } as const;
const specs: string[] = [];
for (let L = 1; L <= TOTAL_LEVELS; L++) {
  if (handmade.has(L) || !inRange(L) || HANDMADE.some((h) => h.level === L)) continue;
  const p = levelPlan(L);
  const kinds = p.kinds.map((k) => (k ? KIND[k] : "?")).join("");
  specs.push([L, p.size, kinds, p.par[0], p.par[1], p.spare, p.maxStart, p.density.toFixed(3), p.rocks, p.chain, p.shape, p.target.toFixed(3), p.finale ? 1 : 0, p.seed, p.target3.toFixed(3), p.tech, p.decoy ? 1 : 0, p.sym, p.rock2, p.mask].join(" "));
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
        if (n % 10 === 0) console.log(`  ${n}/${lines.length} levels (${Math.round((performance.now() - t0) / 1000)}s)`);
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
  const [L, par, success, finale, ng, star3, sym, decoys, ...gs] = head.split(" ");
  const level = Number(L);
  const goals: PuzzleGoal[] = gs.slice(0, Number(ng)).map((g) => {
    const [k, v, n] = g.split(":").map(Number);
    const kind = GOAL[k];
    return kind === "rocks" || kind === "clear" || kind === "glow"
      ? { kind }
      : kind === "make"
        ? { kind, tile: v }
        : kind === "order"
          ? { kind, tile: v, count: n }
          : { kind, length: v };
  });
  const glow = glowTxt && glowTxt.trim() !== "-" ? glowTxt.trim().split(",").map(Number) : undefined;
  const p: Puzzle = {
    seed: levelPlan(level).seed,
    tier: tierOf(level),
    board: boardTxt.trim().split(",").map(Number),
    queue: queueTxt.trim().split(",").map(Number),
    goals,
    par: Number(par),
    solution: solTxt.trim().split(",").map(Number),
    label: labelOf(level),
    ...(glow ? { glow } : {}),
  };
  levels[level - 1] = verify(level, p);
  report.push(`${level}\t${slotOf(level)}\tpar ${par}\twin ${Math.round(Number(success) * 100)}%, 3 stars ${Math.round(Number(star3) * 100)}%\tfinale ${finale}\t${SYM_NAME[Number(sym)]}${Number(decoys) ? ` + ${decoys} decoys` : ""}\t${goalsText(goals)}\t${worldOf(level).name}`);
}

for (let L = 1; L <= TOTAL_LEVELS; L++) if (!levels[L - 1]) throw new Error(`level ${L} missing`);
writeFileSync(jsonPath, JSON.stringify(levels));
report.sort((a, b) => parseInt(a) - parseInt(b));
writeFileSync(reportPath, "level\tslot\tpar\tsimulated win / 3 stars\tfinale merges\tpattern\tgoals\tworld\n" + report.join("\n") + "\n");
console.log(`done: ${TOTAL_LEVELS} levels in ${Math.round((performance.now() - t0) / 1000)}s, all verified (report: scripts/levelgen/report.tsv)`);
