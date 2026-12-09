/**
 * Balance simulator: bots play thousands of games so we can tune difficulty
 * without guessing. Run: npm run sim
 *
 *  - "casual" bot: places next to a matching tile if it can, otherwise random.
 *  - "good" bot: one-move lookahead (points, smashed rocks, open space, adjacency).
 *
 * Targets (see DECISIONS.md): a good player's typical game lasts ~45–90 moves
 * (2–4 minutes), reaches Level 3+, and spends real time in danger (≤5 empty squares).
 */
import { emptyCells, neighbors, placeAndResolve, ROCK } from "../src/engine/board";
import { levelOf, newGame, playMove, type GameState } from "../src/engine/game";
import { nextRandom } from "../src/engine/rng";

type Bot = (s: GameState, rand: () => number) => number;

const casual: Bot = (s, rand) => {
  const empties = emptyCells(s.board);
  const near = empties.filter((i) => neighbors(i).some((n) => s.board[n] === s.current));
  const pool = near.length && rand() < 0.7 ? near : empties;
  return pool[Math.floor(rand() * pool.length)];
};

const good: Bot = (s, rand) => {
  let best = -Infinity;
  let pick = -1;
  for (const i of emptyCells(s.board)) {
    const r = placeAndResolve(s.board, i, s.current);
    let v = r.points * 2 + r.steps.reduce((n, st) => n + st.smashed.length, 0) * 60;
    v += emptyCells(r.board).length * 8;
    if (!r.steps.length) v += neighbors(i).filter((n) => s.board[n] === s.current).length * 15;
    if (i === s.rockTarget) v += 5; // slightly prefer blocking the rock target
    v -= neighbors(i).filter((n) => r.board[n] === ROCK).length * 3;
    v += rand();
    if (v > best) {
      best = v;
      pick = i;
    }
  }
  return pick;
};

function run(name: string, bot: Bot, games: number) {
  let botRng = 1234;
  const rand = () => {
    const [r, n] = nextRandom(botRng);
    botRng = n;
    return r;
  };
  const moves: number[] = [];
  const levels = new Map<number, number>();
  let dangerMoves = 0;
  let totalMoves = 0;
  let smashed = 0;
  let topTiles = 0;
  for (let g = 0; g < games; g++) {
    let s = newGame("endless", 10_000 + g);
    while (!s.over) {
      s = playMove(s, bot(s, rand))!.state;
      totalMoves++;
      if (emptyCells(s.board).length <= 5) dangerMoves++;
    }
    moves.push(s.moves);
    levels.set(levelOf(s), (levels.get(levelOf(s)) ?? 0) + 1);
    smashed += s.rocksSmashed;
    topTiles += s.topTile;
  }
  moves.sort((a, b) => a - b);
  const pct = (p: number) => moves[Math.floor(p * (moves.length - 1))];
  const lv = [...levels.entries()].sort().map(([l, n]) => `L${l} ${Math.round((n / games) * 100)}%`).join("  ");
  console.log(
    `${name.padEnd(7)} moves p10/p50/p90: ${pct(0.1)}/${pct(0.5)}/${pct(0.9)}  ` +
      `final level: ${lv}  avg top tile ${(topTiles / games).toFixed(1)}  ` +
      `rocks smashed/game ${(smashed / games).toFixed(1)}  time in danger ${Math.round((dangerMoves / totalMoves) * 100)}%`,
  );
}

const games = Number(process.argv[2] ?? 2000);
run("casual", casual, games);
run("good", good, games);
