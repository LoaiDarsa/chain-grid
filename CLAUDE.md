# Chain Grid: project memory for Claude

Read this first in every session. It is the shared brain of the project.

## Who does what
- **Claude is the only developer.** Claude plans, codes, tests, deploys and keeps these docs current.
- **Loai (repo owner, LoaiDarsa) is the product owner.** He plays builds and approves direction.
  He is new to coding, so explain changes in plain language, show results (live link, screenshots),
  and ask him only for decisions that are his: product direction, money, accounts, anything public or irreversible.

## Links (Loai's)
- Game (public): https://loaidarsa.github.io/chain-grid/
- Game dashboard (private, Loai's claude.ai artifact): https://claude.ai/artifact/KGao3LN7wShPNwcW79zHBB
  KPIs, level difficulty, rewards, Endless length, roadmap, changes. Refresh: `tools/dashboard/build-data.ts`
  (see DECISIONS.md, 2026-12-14). Give Loai this link whenever he asks for "the dashboard".
- Repo: https://github.com/LoaiDarsa/chain-grid

## What we are building
A quick (2–4 minute), fair, ad-supported merge puzzle for university students and office workers.
- Core loop: place the given tile on a 5×5 board; 3+ touching equal tiles merge into one tile of value+1
  at the placed cell; merges can chain. Board full = game over.
- Pacing (Endless): waves of Calm → Build-up → Rush → Breather, each wave tougher (`src/engine/dealer.ts`).
  Rocks follow the rock rule: first empty square, outer ring first, clockwise from a seeded corner; a ghost rock +
  countdown shows where. A merge smashes every rock touching any of its merging tiles. Danger mode at ≤5 empty squares.
- Growth and choices: the board grows 5×5 → 6×6 (wave 2) → 7×7 (wave 4); each growth offers 3 perks (pick 1).
- Tools charge from actions (Hammer ← rocks smashed, Bomb ← chains, Swap ← merges; Swap trades two neighbours).
  Supernova wipes the board for value² points, charged by merges/chains/Combos, costlier each use.
  Long-term layer: the "Your tiles" collection (1–9). In-game streak is called **Combo**.
- Fever: 3 merging moves in a row → points and Supernova charge ×2 until a move without a merge.
  Music (`src/ui/music.ts`) follows the phase and Fever.
- Daily puzzle: a crafted, solver-verified 5×5 board with the whole tile queue shown and one goal; par + stars;
  Mon–Tue gentle, Wed–Fri medium, weekend tough (`src/engine/puzzle.ts`).
- Journey (the progression): worlds of 10 levels with a fixed rhythm (learn → Hard → breather → twist → Super Hard →
  victory lap), 1–3 stars, same level every replay (`src/engine/journey.ts`). Since Dec 15 (testers: boring, lost):
  LONG levels, 8–24 moves, next 3 tiles shown (Puzzle.view), "Moves left", TIDY stars (Puzzle.tidy: tiles left on the
  board at the win; Dec 16), a composed deal (warm-up, build-up, rush, finale from fair bags) on a tight budget,
  ONE goal per world early on (Make the target number → Smash every rock → Light every glowing square), obstacles
  added one per world (rocks, numbered rocks ROCK2, walls/rooms). Tiles come from a fair bag per level. Guided levels
  1, 2, 21, 31 (Puzzle.guide: a hand on the one square that works, one line of text, no card). Built by the C level
  builder (`scripts/levelgen/levelgen.c`, "F" mode, needs gcc) via `npm run levels` into `src/engine/levels.json`
  (200 levels); hand-made levels in `src/engine/handmade.ts`. Tests re-check every level. The Daily stays a short
  riddle with the whole queue shown.
- Hearts (`src/engine/lives.ts`): 5, lose one on fail / restart / leave after a move, +1 per 20 min, opt-in ad +1,
  never sold. No undo in puzzles. Star chests (`src/engine/chests.ts`): every 30 chest stars (Hard ×2, Super Hard ×3),
  fixed reward cycle incl. tile themes.
- Screens: Home (Play button, Daily + Endless cards, hearts, Settings with collection/how to play/themes/sound) · Journey map → goal card → focused game screen (console only) with a pause menu
  (Restart, Home, How to play, Sound, Guide, fair-dealer schedule). Tutorial = before/after mini boards.
- Keep it simple: Loai found trophies/double streaks confusing. Every helper has one icon (`src/ui/icons.ts`) used
  everywhere. Add new UI only when it earns its space.
- **MAIN GAME since Dec 17: Swipe & Chain** (`index.html`, `src/engine/swipe.ts`, `src/swipe-main.ts`): 4×4, every
  swipe slides all tiles, equal pairs merge to v+1, a fresh merge next to an equal number chains; fair shuffled bag
  (six 1s, four 2s, two 3s), next tile shown, it enters by a fixed rule (opposite edge, square nearest the middle)
  and peeks in at each edge beside that square. Loai: "by far better" than tap-to-place.
  Screens: Home (Play = free game, saved and resumable · Daily card · How to play · Sound) → game screen.
  **Swipe Daily** (`src/engine/swipe-daily.ts`): date-seeded game, same for everyone, 40 swipes, "score as much as you
  can"; 3 star lines from a fixed bot that sees only what a player sees (Mon–Tue 85% of its score, Wed–Fri 92%,
  weekend 100%); one counted try, saved as its swipes and resumable; Wordle-style share text.
  Loai chose (Dec 17): bring over only Home + Daily; Journey, hearts and chests are dropped; the tap-to-place game at
  `classic.html` (no longer linked) gets removed soon. `swipe.html` only forwards to `./`. See DECISIONS.md 2026-12-17.
- Hook: **Daily puzzle** (same puzzle for everyone, seeded by local date) + Wordle-style share text with stars.
- Money: **rewarded ads** (player's choice: Endless undo, puzzle hint), later capped interstitials and "remove ads".
- Positioning: **"Fair dealer."** After the Oct 2026 Block Blast teardown (pieces rigged around ad value),
  honesty is our selling point.
- Not original as a mechanic (Triple Town 2010; number versions exist, e.g. Number Merge Master on Y8).
  Our edge is daily + share + fairness + feel + a distinctive theme. Never copy another game's look.

## Non-negotiable principles
1. **The dealer is fair.** Tiles come only from the published wave schedule (by deal index) + the seeded RNG. Never let board, score,
   history, spend or ads influence what is dealt. Rocks follow the published rock rule (fixed order from a seeded
   corner); they never look at tile values or aim at the player. Perk offers use their own stream (perkRng).
   Tools and Supernova are earned in play only and never change what the dealer deals. Features follow rules,
   not dice ("randomness for the experience, not for how features are generated"). The "no rigging" test in
   `tests/engine.test.ts` must stay.
2. **No dark patterns.** Rewarded ads are opt-in. No fake scores, no forced losses, no hidden difficulty.
   Hearts and chest rewards are never sold for money; chests follow a published cycle (no random loot).
   Any adaptive help must be disclosed to the player.
3. **Not aimed at children.** Design and market for 13+ / adults (Google Play Families policy otherwise applies).
4. **Engine stays pure.** `src/engine/*` has no DOM, no `Math.random`, no globals. All game rules are unit-tested.

## Architecture
```
src/engine/   pure game logic (rng, dealer/waves, board rules + rock rule, perks, game state + undo, daily puzzle + solver, share text)
src/ui/       browser-only helpers (ads, analytics, board view, effects, icons, mini boards, storage, tutorial)
scripts/      balance simulator
src/main.ts   wires UI to engine, animations, event handlers
src/styles.css
tests/        Vitest unit tests for the engine
index.html    Vite entry
```
- Ads go through `AdProvider` (`src/ui/ads.ts`). Swap `PlaceholderAds` for CrazyGames SDK / AdMob later.
- Analytics go through `track()` (`src/ui/analytics.ts`). Wire to a real service before launch.

## Commands
- `npm run dev` local dev server · `npm run check` type-check + tests · `npm run build` production build
- `npm run levels` rebuilds the prebuilt Journey levels · `npm run sim` balance simulator: bots play thousands of games; use it before changing the wave schedule, rock rule, tool costs or Supernova
- Deploy: push to `main` → GitHub Actions runs checks, builds and publishes to GitHub Pages:
  https://loaidarsa.github.io/chain-grid/

## How Claude works on this repo
1. Read `ROADMAP.md` to see the current milestone; pick the next unchecked item.
2. Engine change → write/adjust tests first, then code. `npm run check` must pass before every commit.
3. UI change → run the build and look at it (Playwright screenshot at 1280px and 390px, or Chrome).
4. Small, descriptive commits straight to `main` (solo project). Never commit secrets.
5. After deploy, open the live link in Chrome and play a round to verify.
6. Record product/tech decisions in `DECISIONS.md`; tick items and add new ones in `ROADMAP.md`.
7. Tell Loai what changed in 2–3 plain sentences plus the live link.

## Key research (Dec 2026) that shaped the plan
- Puzzle ≈ 44% of casual IAP revenue H1 2026; merge growing; installs overall declining; 181k mobile games
  launched in 6 months to May 2026 (AI flood), so quality + distribution matter most.
- Retention: median D1 ~22%, D7 ~4% (GameAnalytics 2026). Target 35/15/5 (D1/D7/D30).
- Rewarded video eCPM ~$8–18 global avg, $2–3 in emerging markets → need tens of thousands of DAU for real income.
- Web portals (CrazyGames: 60M+ monthly users, ad revenue share, €100 payout min) are the first channel.
- Google Play new personal accounts: closed test with 12 testers for 14 continuous days before production.
- Google pays Lebanon via check or wire (no EFT) → confirm USD wire-capable bank before launch.
- Free growth that worked for a solo daily game: TikTok picture carousels; Reddit/Discord for feedback.
