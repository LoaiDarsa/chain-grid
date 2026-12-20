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
  Free-game balance (bots), the Daily's star lines and bot scores for the next 14 days, analytics events, roadmap,
  changes. A Data-type artifact, slug 93f17a85-5a74-4458-86c0-658cc0d47676: its page is the document files/index.html
  (source: tools/dashboard/index.html) and its datasets are files balance, daily, changes, roadmap, events.
  Refresh: `npm run dashboard` → upload tools/dashboard/out/*.json, then point each datasets/<id> at the new url.
  Give Loai this link whenever he asks for "the dashboard".
- Repo: https://github.com/LoaiDarsa/chain-grid

## What we are building
A quick (2–4 minute), fair, ad-supported merge puzzle for university students and office workers.
**Swipe & Chain** (main game since Dec 17; Loai: "by far better" than the first, tap-to-place game, which was removed
the same day and lives only in git history before commit "Remove the classic tap-to-place game").
- Core loop (`src/engine/swipe.ts`): 4×4 board. Every swipe slides all tiles as far as they go; two equal numbers that
  collide merge into the next number (once per swipe). Chain reaction (our twist): a tile that just merged and touches
  equal numbers takes them in too, wave after wave; points `v²·5·link`. Game over when no swipe moves anything.
- **Waves (Dec 18; rebalanced Dec 20 by the balance study, see DECISIONS.md; Loai: "a rush that builds up, goes fast,
  then calms down, like Piano Tiles", then "not easy boring, not hard always reach the same place"):** waves of 47
  swipes: Calm 12 (no clock) → Build-up 10 (a beat starts, 2.2 s → 1.3 s) → RUSH 20 (beat 0.9 s, ×0.9 each wave, min
  0.3 s; points ×2) → Breather 5 (no clock; level up). Miss the beat and the next tile DROPS in at the top row,
  nearest the middle (`drop`, `dropSpot`; shown by a dashed marker); AT MOST ONE drop per swipe (`state.dropped`; the
  beat waits for the next swipe). Drops are saved in the free run as "x". Beat bar under the HUD, phase banners, rush
  glow, music moods (src/ui/music.ts: calm/build/fever/breather). The beat pauses when the tab is hidden or a card is open.
- **Levels:** at each breather the level goes up and new tiles step up by one, with NO top level (1-2-3 → 2-3-4 → …);
  a new level starts a fresh bag. Free-game bag: five 1s, four 2s, three 3s (shifted by the level). Tiles left below
  the lowest value in force are STONES (grey, cracked): a stone breaks when a merge happens right
  next to it; two equal stones can still merge. Depends only on the swipe count. HUD: "Level 2 · next in 14 ·
  record". Personal record tile (all-time) celebrated in game; corner tip (2048's trick) in help for games 1–5,
  in How to play and on the game-over card. Tiles above 10 have gradient colours (src/ui/tiles.ts). The Daily uses
  PLAIN_RULES (no levels, no waves, no clock, bag six 1s/four 2s/two 3s), so it is unchanged. Saved free games carry
  FREE_RULES_VERSION; bump it whenever SWIPE_RULES change.
- **Balance lab** (`scripts/balance/`): engine.h (C port, verified by check.c against gen-check.ts output: must be 0
  mismatches), lab.c (simulated players with think time), search.py (rule search vs targets), final.sh (before/after).
  Use it before changing waves, beat, levels, bag or drops.
- Fair dealer: tiles come from a shuffled bag that always holds the same tiles (Daily six 1s, four 2s, two 3s; free
  game five/four/three; seeded RNG only). The next
  tile is shown, and it enters by a fixed rule: on the edge you swiped away from, at the empty square nearest that
  edge's middle. A small copy of it peeks in at each edge beside the square it would enter on that swipe; while
  dragging, that one grows and the others fade.
- Screens (`src/main.ts`, `src/styles.css`, `index.html`): Home (Play = free game, saved as its swipes and resumable ·
  Daily card · How to play · Sound · day-streak chip) → game screen (Home, New game, Sound) → cards (game over, Daily
  intro, Daily result with Share, How to play).
- **Daily** (`src/engine/swipe-daily.ts`): date-seeded, same game for everyone, 40 swipes, "score as much as you can".
  3 star lines shown up front, from a fixed bot that sees only what a player sees (board + next tile; assumes a 1 after
  that): 3★ = 85% / 92% / 100% of its score (Mon–Tue / Wed–Fri / weekend), 2★ = 75%, 1★ = 50% of the 3★ line.
  One counted try (retries would only memorise the deck); saved as its swipes, resumable. Spoiler-free share text.
- Hook: the Daily + Wordle-style share text. Money: rewarded ads later (player's choice), then capped interstitials and
  "remove ads". Positioning: **"Fair dealer."** After the Oct 2026 Block Blast teardown (pieces rigged around ad
  value), honesty is our selling point.
- **Online (Dec 17, Loai chose Supabase, guest + optional saved account). Boards are all about the Daily (Loai, 23:13:
  mixing Daily and free-game boards confused): Today = today's Daily score, This week = total of the week's Dailies
  (Mon–Sun of the player's Daily day), All time = total of every Daily. Free game: personal best only, no board.** Nothing goes online until a player picks a nickname; then a guest (anonymous) account is
  made. Finished runs are sent as seed/day + swipes; the server function replays them with the game's own engine
  (`src/engine/verify.ts`, copied into the function at deploy) and stores the real score. Daily: first finished try
  only, day must be open in some time zone. Public: nickname + scores only. Runs queue offline (localStorage).
  "Save my account" (Google / email) is the next step and needs Loai's setup in Supabase.
  Boards are read with the SQL function daily_leaderboard(board, p_day) (the old leaderboard() is left unused).
  Loai's Supabase project: ref zybndkyumrxhpyxwlrvo (org "Chain Grid", eu-west-1), named in `online.config.json`
  (URL + publishable key, both public by design). Claude manages it through the Supabase connector (apply_migration,
  deploy_edge_function "game" with verify_jwt false and files index.ts + engine/*.ts). The GitHub "server" job is a
  second route that runs only if a SUPABASE_ACCESS_TOKEN secret exists. The workspace can't reach supabase.co:
  test online features in a browser.
- Next after online: extras like undo, studied first with bots. Loai dropped levels/Journey, hearts and chests for now.
- Keep it simple: Loai found trophies/double streaks confusing. Add new UI only when it earns its space.
- Not original as a mechanic (2048-style swipe-merge, Threes; merge games everywhere). Our edge is the chain twist,
  the Daily + share, fairness, feel, and a distinctive theme (still to do). Never copy another game's look.

## Non-negotiable principles
1. **The dealer is fair.** Tiles come only from the published bag + the seeded RNG, and enter only by the published
   entry rule. Never let board, score, history, spend or ads influence what is dealt or where it goes. Features follow
   rules, not dice ("randomness for the experience, not for how features are generated"). The "fair dealer (no
   rigging)" tests in `tests/swipe.test.ts` must stay.
2. **No dark patterns.** Rewarded ads are opt-in. No fake scores, no forced losses, no hidden difficulty.
   Nothing that affects play is sold for money without Loai's explicit decision. Any adaptive help must be disclosed.
3. **Not aimed at children.** Design and market for 13+ / adults (Google Play Families policy otherwise applies).
4. **Engine stays pure.** `src/engine/*` has no DOM, no `Math.random`, no globals. All game rules are unit-tested.

## Architecture
```
src/engine/   pure game logic: rng.ts (seeded mulberry32), swipe.ts (rules, chains, bag, entry rule),
              swipe-daily.ts (date seed, 40 swipes, bot star lines, stars, streak, share text),
              verify.ts (strict replay of a run for the server, day/week rules, nickname rules)
src/ui/       browser-only helpers: effects (sound, particles, haptics), tiles (colours), icons, analytics,
              ads (AdProvider, for later), music (kept for a later sound pass)
src/main.ts   screens, animations, input (swipe / arrows / WASD), saved runs (localStorage cg-swipe-*)
src/online.ts guest sign-in, nickname, sending runs (queued), leaderboards; loads @supabase/supabase-js lazily
supabase/     migrations/*.sql (tables, RLS, leaderboard()), functions/game (server function), config.toml
              Deployed by the "server" job in .github/workflows/deploy.yml with the SUPABASE_ACCESS_TOKEN secret
              (Loai's; never in chat or the repo). scripts/sync-server-engine.mjs copies the engine into functions/game/engine (committed; a test checks it matches).
src/styles.css
scripts/      swipe-sim.ts (bots play many games per rule set), balance/ (C balance lab, see above)
tests/        Vitest unit tests for the engine
tools/        dashboard/build-data.ts (data for Loai's dashboard artifact)
index.html    the game · swipe.html forwards old prototype links to ./
```
- Analytics go through `track()` (`src/ui/analytics.ts`), console only in dev. Wire to a real service before launch.

## Commands
- `npm run dev` local dev server · `npm run check` type-check + tests · `npm run build` production build
- `npm run sim` balance simulator: bots play many games; use it before changing the bag, board size, chains or scoring
- `npm run dashboard` rebuilds the dashboard data files (then upload them to the dashboard artifact)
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
