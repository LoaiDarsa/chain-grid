/**
 * Balance simulator: bots play thousands of games so we can tune difficulty
 * without guessing. Run: npm run sim [games]
 *
 *  - "casual" bot: places next to a matching tile if it can, otherwise random;
 *    picks perks at random and never uses boosters.
 *  - "good" bot: one-move lookahead (points, smashed rocks, open space,
 *    adjacency), uses Hammer when nearly full and Swap when it helps.
 *
 * Targets (see DECISIONS.md): casual ~3 min, good ~4–5 min, most good games see
 * the biggest board, goals completed often enough to feel rewarding (~40–65%).
 */
import { blastArea, emptyCells, neighbors, placeAndResolve, ROCK, sizeOf } from "../src/engine/board";
import { choosePerk, has, levelOf, newGame, playMove, useBomb, useHammer, useSwap, type GameState } from "../src/engine/game";
import { PERK_IDS, type PerkId } from "../src/engine/perks";
import { nextRandom } from "../src/engine/rng";

type Rand = () => number;
interface Bot {
  place: (s: GameState, rand: Rand) => number;
  perk: (offer: PerkId[], rand: Rand) => PerkId;
  /** Optional free actions before placing (boosters). */
  act?: (s: GameState) => GameState;
}

const casual: Bot = {
  place: (s, rand) => {
    const n = sizeOf(s.board);
    const empties = emptyCells(s.board);
    const near = empties.filter((i) => neighbors(i, n).some((x) => s.board[x] === s.current));
    const pool = near.length && rand() < 0.7 ? near : empties;
    return pool[Math.floor(rand() * pool.length)];
  },
  perk: (offer, rand) => offer[Math.floor(rand() * offer.length)],
  act: (s) => {
    if (!s.over) return s;
    if (s.bombs > 0) {
      const rock = s.board.findIndex((v) => v === ROCK);
      return useBomb(s, rock >= 0 ? rock : Math.floor(s.board.length / 2)) ?? s;
    }
    if (s.hammers > 0) return useHammer(s, Math.max(0, s.board.findIndex((v) => v === ROCK))) ?? s;
    return s;
  },
};

function value(s: GameState, i: number, tile: number) {
  const n = sizeOf(s.board);
  const r = placeAndResolve(s.board, i, tile, { smashDiagonal: has(s, "breaker") });
  let v = r.points * 2 + r.steps.reduce((k, st) => k + st.smashed.length, 0) * 60;
  v += emptyCells(r.board).length * 8;
  if (!r.steps.length) v += neighbors(i, n).filter((x) => s.board[x] === tile).length * 15;
  if (s.rockTargets.includes(i)) v += 5;
  v -= neighbors(i, n).filter((x) => r.board[x] === ROCK).length * 3;
  return v;
}
const bestFor = (s: GameState, tile: number) => Math.max(...emptyCells(s.board).map((i) => value(s, i, tile)));

const PERK_RANK: PerkId[] = ["breaker", "slowRocks", "toolkit", "shield", "lookout"];
const good: Bot = {
  place: (s, rand) => {
    let best = -Infinity;
    let pick = -1;
    for (const i of emptyCells(s.board)) {
      const v = value(s, i, s.current) + rand();
      if (v > best) {
        best = v;
        pick = i;
      }
    }
    return pick;
  },
  perk: (offer) => PERK_RANK.find((p) => offer.includes(p)) ?? offer[0],
  act: (s) => {
    if (s.swaps > 0 && s.current !== s.next && bestFor(s, s.next) > bestFor(s, s.current) + 60) s = useSwap(s) ?? s;
    if (s.bombs > 0 && emptyCells(s.board).length <= 3) {
      const n = sizeOf(s.board);
      let best = -1;
      let bestRocks = 0;
      s.board.forEach((_, i) => {
        const area = blastArea(i, n);
        const rocks = area.filter((c) => s.board[c] === ROCK).length * 3 + area.filter((c) => s.board[c] > 0 && s.board[c] <= 2).length;
        if (rocks > bestRocks) {
          bestRocks = rocks;
          best = i;
        }
      });
      if (best >= 0) s = useBomb(s, best) ?? s;
    }
    if (s.hammers > 0 && emptyCells(s.board).length <= 2) {
      const rock = s.board.findIndex((v) => v === ROCK);
      if (rock >= 0) s = useHammer(s, rock) ?? s;
    }
    return s;
  },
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
  const sizes = new Map<number, number>();
  let dangerMoves = 0;
  let totalMoves = 0;
  let smashed = 0;
  let topTiles = 0;
  let goalsDone = 0;
  let goalsSeen = 0;
  const perkPicks = new Map<string, number>();
  for (let g = 0; g < games; g++) {
    let s = newGame("endless", 10_000 + g);
    for (;;) {
      if (s.perkOffer) {
        const p = bot.perk(s.perkOffer, rand);
        perkPicks.set(p, (perkPicks.get(p) ?? 0) + 1);
        s = choosePerk(s, p)!;
      }
      if (bot.act) s = bot.act(s);
      if (s.over) break;
      const r = playMove(s, bot.place(s, rand))!;
      if (r.goalResult) goalsSeen++;
      s = r.state;
      totalMoves++;
      if (emptyCells(s.board).length <= 5) dangerMoves++;
      if (s.over && bot.act) s = bot.act(s); // a hammer can rescue a full board
      if (s.over) break;
    }
    moves.push(s.moves);
    levels.set(levelOf(s), (levels.get(levelOf(s)) ?? 0) + 1);
    sizes.set(sizeOf(s.board), (sizes.get(sizeOf(s.board)) ?? 0) + 1);
    smashed += s.rocksSmashed;
    topTiles += s.topTile;
    goalsDone += s.goalsDone;
  }
  moves.sort((a, b) => a - b);
  const pct = (p: number) => moves[Math.floor(p * (moves.length - 1))];
  const dist = (m: Map<number, number>, label: string) =>
    [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${label}${k} ${Math.round((n / games) * 100)}%`).join(" ");
  console.log(`${name}: moves p10/p50/p90 ${pct(0.1)}/${pct(0.5)}/${pct(0.9)} | final ${dist(levels, "L")} | board ${dist(sizes, "")}`);
  console.log(
    `   top tile ${(topTiles / games).toFixed(1)} | rocks smashed ${(smashed / games).toFixed(1)}/game | danger ${Math.round((dangerMoves / totalMoves) * 100)}% of moves` +
      ` | goals ${(goalsDone / games).toFixed(1)}/game, ${Math.round((goalsDone / Math.max(goalsSeen, 1)) * 100)}% completed`,
  );
  if (name === "good") console.log(`   perks picked: ${PERK_IDS.map((p) => `${p} ${perkPicks.get(p) ?? 0}`).join(", ")}`);
}

const games = Number(process.argv[2] ?? 2000);
run("casual", casual, games);
run("good", good, games);
