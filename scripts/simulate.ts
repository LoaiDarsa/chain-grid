/**
 * Balance simulator: bots play thousands of Endless games so we can tune the
 * wave pacing without guessing. Run: npm run sim [games]
 *
 *  - "casual" bot: places next to a matching tile if it can, otherwise random;
 *    random perks; only uses tools / Supernova when the board is full.
 *  - "good" bot: one-move lookahead (points, smashed rocks, open space,
 *    adjacency, avoids revealed rock squares), uses tools and Supernova sensibly.
 *
 * Targets (DECISIONS.md, v2): casual median ~60–80 moves (~3 min), good ~110–150
 * (~5 min); most good games reach the 7×7 board; tools earned a few times a game
 * each; Supernova used ~1–2 times by good players.
 */
import { blastArea, emptyCells, neighbors, placeAndResolve, ROCK, sizeOf } from "../src/engine/board";
import { PHASE_LABEL } from "../src/engine/dealer";
import { canNova, choosePerk, has, newGame, phaseOf, playMove, useBomb, useHammer, useNova, useSwap, type GameState, type Tool } from "../src/engine/game";
import { PERK_IDS, type PerkId } from "../src/engine/perks";
import { nextRandom } from "../src/engine/rng";

type Rand = () => number;
interface Bot {
  place: (s: GameState, rand: Rand) => number;
  perk: (offer: PerkId[], rand: Rand) => PerkId;
  /** Free actions before placing (tools, Supernova). */
  act: (s: GameState) => GameState;
}

/** Last-ditch rescue when the board is full. */
function rescue(s: GameState): GameState {
  if (!s.over) return s;
  if (canNova(s)) return useNova(s)!.state;
  if (s.tools.bomb > 0) {
    const rock = s.board.findIndex((v) => v === ROCK);
    return useBomb(s, rock >= 0 ? rock : Math.floor(s.board.length / 2)) ?? s;
  }
  if (s.tools.hammer > 0) return useHammer(s, Math.max(0, s.board.findIndex((v) => v === ROCK))) ?? s;
  return s;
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
  act: rescue,
};

function value(s: GameState, i: number, tile: number) {
  const n = sizeOf(s.board);
  const r = placeAndResolve(s.board, i, tile, { bigJump: has(s, "mergeMaster") });
  let v = r.points * 2 + r.steps.reduce((k, st) => k + st.smashed.length, 0) * 60;
  v += emptyCells(r.board).length * 8;
  if (!r.steps.length) v += neighbors(i, n).filter((x) => s.board[x] === tile).length * 15;
  if (s.rockTargets.includes(i)) v -= 10;
  return v;
}

const PERK_RANK: PerkId[] = ["secondWind", "mergeMaster", "novaCore", "longBreather", "chainReactor", "rockCrusher"];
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
    const n = sizeOf(s.board);
    const free = () => emptyCells(s.board).length;
    // Swap: take a neighbour swap that merges right now.
    if (s.tools.swap > 0) {
      for (let a = 0; a < s.board.length && s.tools.swap > 0; a++) {
        for (const b of neighbors(a, n)) {
          if (b < a) continue;
          const r = useSwap(s, a, b);
          if (r && r.steps.length) {
            s = r.state;
            break;
          }
        }
      }
    }
    // Supernova: fire when it's crowded (more tiles = more points).
    if (canNova(s) && free() <= Math.max(4, Math.floor(n * n * 0.2))) s = useNova(s)!.state;
    if (s.tools.bomb > 0 && free() <= 3) {
      let best = -1;
      let bestScore = 0;
      s.board.forEach((_, i) => {
        const area = blastArea(i, n);
        const sc = area.filter((c) => s.board[c] === ROCK).length * 3 + area.filter((c) => s.board[c] > 0 && s.board[c] <= 2).length;
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      });
      if (best >= 0) s = useBomb(s, best) ?? s;
    }
    if (s.tools.hammer > 0 && free() <= 2) {
      const rock = s.board.findIndex((v) => v === ROCK);
      if (rock >= 0) s = useHammer(s, rock) ?? s;
    }
    return rescue(s);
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
  const endWave = new Map<number, number>();
  const endPhase = new Map<string, number>();
  const sizes = new Map<number, number>();
  const toolsEarned: Record<Tool, number> = { hammer: 0, bomb: 0, swap: 0 };
  let dangerMoves = 0;
  let totalMoves = 0;
  let dropped = 0;
  let smashed = 0;
  let topTiles = 0;
  let novas = 0;
  let fevers = 0;
  let feverMoves = 0;
  let scores = 0;
  const perkPicks = new Map<string, number>();
  for (let g = 0; g < games; g++) {
    let s = newGame(10_000 + g);
    for (;;) {
      if (s.perkOffer) {
        const p = bot.perk(s.perkOffer, rand);
        perkPicks.set(p, (perkPicks.get(p) ?? 0) + 1);
        s = choosePerk(s, p)!;
      }
      s = bot.act(s);
      if (s.over) break;
      const r = playMove(s, bot.place(s, rand))!;
      for (const t of r.toolsGained) toolsEarned[t]++;
      dropped += r.rocksDropped.length;
      if (r.feverStarted) fevers++;
      s = r.state;
      totalMoves++;
      if (emptyCells(s.board).length <= 5) dangerMoves++;
      if (s.over) s = bot.act(s);
      if (s.over) break;
    }
    moves.push(s.moves);
    const ph = phaseOf(s);
    endWave.set(ph.wave, (endWave.get(ph.wave) ?? 0) + 1);
    endPhase.set(PHASE_LABEL[ph.name], (endPhase.get(PHASE_LABEL[ph.name]) ?? 0) + 1);
    sizes.set(sizeOf(s.board), (sizes.get(sizeOf(s.board)) ?? 0) + 1);
    smashed += s.rocksSmashed;
    topTiles += s.topTile;
    novas += s.novasUsed;
    feverMoves += s.feverMoves;
    scores += s.score;
  }
  moves.sort((a, b) => a - b);
  const pct = (p: number) => moves[Math.floor(p * (moves.length - 1))];
  const share = (m: Map<string | number, number>, label = "") =>
    [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${label}${k} ${Math.round((n / games) * 100)}%`).join(" ");
  const per = (x: number) => (x / games).toFixed(1);
  console.log(`${name}: moves p10/p50/p90 ${pct(0.1)}/${pct(0.5)}/${pct(0.9)} | avg score ${Math.round(scores / games)} | board ${share(sizes)}`);
  console.log(`   ends in wave ${share(endWave, "W")} | ends during ${share(endPhase)}`);
  console.log(
    `   rocks dropped ${per(dropped)} smashed ${per(smashed)} /game | danger ${Math.round((dangerMoves / totalMoves) * 100)}% of moves | top tile ${per(topTiles)}`,
  );
  console.log(`   tools earned /game: hammer ${per(toolsEarned.hammer)} bomb ${per(toolsEarned.bomb)} swap ${per(toolsEarned.swap)} | Supernovas ${per(novas)}`);
  console.log(`   Fever: ${per(fevers)} per game, ${Math.round((feverMoves / totalMoves) * 100)}% of moves in Fever`);
  if (name === "good") console.log(`   perks picked: ${PERK_IDS.map((p) => `${p} ${perkPicks.get(p) ?? 0}`).join(", ")}`);
}

const games = Number(process.argv[2] ?? 1000);
run("casual", casual, games);
run("good", good, games);
