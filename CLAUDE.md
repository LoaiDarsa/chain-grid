# Chain Grid: project memory for Claude

Read this first in every session. It is the shared brain of the project.

## Who does what
- **Claude is the only developer.** Claude plans, codes, tests, deploys and keeps these docs current.
- **Loai (repo owner, LoaiDarsa) is the product owner.** He plays builds and approves direction. He wants his ideas tested
  and doubted, not just agreed to (Dec 26): the numbers he gives are examples; test, then use what the game needs.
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
A quick (3–6 minute), fair, ad-supported merge puzzle for university students and office workers.
**Swipe & Chain** (`src/engine/swipe.ts`): 4×4 board. Every swipe slides all tiles as far as they go; two equal numbers
that meet merge into the next number. Chain (our twist): a tile that just merged and touches equal numbers takes them in
too, link after link; points `v²·5·link`. Game over when no swipe moves anything.
- **Free game** (rules chosen Dec 26 with the balance lab; `SWIPE_RULES`): waves of Calm 14 → Build-up 8 (a beat starts,
  2.6 → 1.6 s) → RUSH 16 (beat 1.1 s, 12% faster each wave, min 0.3 s; points ×2; an extra tile every 5th swipe) →
  Breather 5 (level up). Each wave has 3 more calm and 2 more rush swipes than the last, until the fifth (26 and 24). Miss
  the beat and the next tile drops in at the top row, nearest the middle (`drop`, `dropSpot`), at most one per swipe; if the
  board is full, the game is lost. Levels never stop: new tiles step up by one at each breather; smaller tiles left behind
  become ROCKS (Loai's rule; `rockHits`): the number is the hits left, 3 at most; every merge right beside a rock is one hit,
  and in a chain every link is one more. Rocks slide but never merge.
- **Gifts** (Loai's idea, Dec 26; `useGift`, free game only): won by long chains, never by dice. HAMMER: a ×4 chain in a rush
  (once per rush, about 1 rush in 4), breaks every rock. BOMB: the first ×5 chain (once per game; 3–6% of a beginner's or
  regular player's games, 11–19% of a strong one's; ×5 is the longest chain possible), clears all but the biggest tile. The
  player taps them; stuck with a helpful gift in hand, the game waits instead of ending (`needsGift`). No points, no effect
  on the coming tiles. Practice board to try both: `?try=gifts` (nothing is saved).
- **Daily** (`src/engine/swipe-daily.ts`, `DAILY_RULES`; new rules Dec 25): the same tiles for everyone, one try, no clock.
  Play until stuck; extra tiles drop in on a fixed schedule (from swipe 31 every 5th, then every 3rd, 2nd, and from 121
  every swipe). Fixed star lines 10,000 / 18,000 / 28,000. A run left unfinished counts as it stands when the day ends.
- **Fair dealer:** one bag for both games, always six 1s, four 2s, two 3s (shifted by the level), seeded RNG only. The next
  tile is shown (and the extra one, when it comes on the coming swipe); it enters on the edge you swiped away from, at
  the empty square nearest that edge's middle; small copies around the board show where.
- **Look (Dec 26).** Loai rejected both extremes: the first look (purple and pink, glows, dashed outlines) felt AI-made, and
  the patterned tile floor of Dec 25 was "terrible, extremely weird". So: a familiar, clean phone puzzle. Centred, rounded,
  solid colours, one clear colour per number (`src/ui/tiles.ts`), white or plain cards, line icons, Rubik for all text.
  Keep to conventions people know from good puzzle games; no themes, no odd type, no full-screen colour changes, no
  glows or purple gradients. Pressure shows in the label, the bar, the frame of the board and a light tint
  (`body[data-phase]`). Three looks to compare (`src/ui/look.ts`, `body[data-look]`: clean, night, bright; by link
  `?look=night` or in Settings). Once Loai picks, remove the other two and the switch.
  For visual changes this big, show options first.
- **Rewards = tile sets** (`TILE_SETS` in `src/engine/progress.ts`): colours only, earned by record tiles (9, 13, 18) and
  days in a row (3, 7, 30), shown in advance, never random, never sold, never taken back. Plus a crown beside last week's
  top three. Loai finds trophies and double streaks confusing: keep it at this.
- **Accounts** (`src/online.ts`): play without one; pick a name = guest (anonymous Supabase user); add a password = the
  account opens anywhere. No email is asked for (Supabase's built-in mail only reaches the project team), so a lost
  password can't be reset. Behind the scenes the login email is `<user id>@players.invalid`. "Continue with Google" shows
  up by itself once Google is switched on in Supabase (needs Loai; the code path is untested until then). Names are
  unique by `nameKey`: case, spaces, _, -, accents and look-alike letters don't count (i, l and 1 are one letter). Progress is joined across devices with `mergeProgress`.
- **Leaderboard = the Daily only** (Loai, Dec 17): Today, This week (Mon–Sun), All time; SQL function `daily_board`.
  Free game: personal best only. Scores come from the server replaying every swipe. `profiles.hidden` keeps test players
  off the boards.
- **Security (check of Dec 26, see DECISIONS.md).** Players reach the database only through `daily_board` and the "game"
  function. New tables and functions start closed; open them in a migration on purpose. Everything anyone can send is
  counted (`take_turn`, `LIMITS` in core.ts). The page may only run its own code and talk to our Supabase project
  (`lockdown` in vite.config.ts): a new outside service (ads, Google, a portal's script) must be added there. Text from
  players or the network goes in with textContent, never innerHTML. No Supabase key belongs on GitHub: Claude deploys the
  server. GitHub steps are pinned to exact versions; `npm ci --ignore-scripts`. If `npm install` crashes with "edgesOut", use
  `npx -y npm@11 install --ignore-scripts`.
- **Statistics:** each finished game sends anonymous numbers (table `game_stats`: mode, rules version, score, swipes, top
  tile, drops, seconds, how many games that device has finished, days since its first). No ids. Stated in privacy.html.
- Money later: rewarded ads (player's choice), then capped interstitials and "remove ads". After the Oct 2026 Block Blast
  teardown (pieces rigged around ad value), honesty is our selling point.
- Not original as a mechanic (2048-style merge, Threes). Our edge: the chain twist, the Daily, fairness, a clean feel.
  Never copy another game's look.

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
src/engine/   pure rules, shared with the server: rng, swipe (rules, chains, bag, waves, extras), swipe-daily (seed, stars,
              streak, share text), progress (records, days, tile sets, joining devices), verify (replaying a run),
              accounts (names, passwords)
src/          main.ts (start-up) · game.ts (board, beat, input) · home.ts · panels.ts (everything in the sheet) ·
              store.ts (localStorage: cg-progress, cg-swipe-free, cg-settings, cg-account ...) · online.ts
src/ui/       tiles (colours), look (the three looks), sheet (<dialog>), effects (sounds, chips), music (adaptive, maqsum drum), icons
supabase/     migrations/*.sql (each safe to run twice) · functions/game: core.ts (what it does) + index.ts (connects it
              to Supabase) + engine/ (copied by scripts/sync-server-engine.mjs; a test checks it matches)
scripts/      balance/ (the lab) · live-check.mjs + daily-run.ts (after every release) · sync-server-engine.mjs
tests/        Vitest; server.test.ts runs core.ts and the real migrations on a local Postgres (PGlite, tools/dev-db.ts)
tools/        dev-server.ts (stand-in for Supabase, port 5400) · look/ (icon and share picture) · dashboard/
index.html · privacy.html · swipe.html (forwards old links) · public/sw.js (offline play)
```
- **Balance lab** (`scripts/balance/`, C): engine.h must match the real engine: `npx vite-node scripts/balance/gen-check.ts
  3000`, build and run check.c, 0 mismatches. lab.c (four player types with think time), gifts.c (phase lengths, gifts,
  levels: the most complete picture), levels.c (how far each gets), feel.c (how often long chains happen), daily.c (does the Daily reward
  skill?), mash.c (does blind mashing pay? must stay well under a casual player), search.py, final.sh. Use it before
  changing waves, beat, levels, bag, drops or extras. Bump FREE_RULES_VERSION / DAILY_VERSION when rules change.
- **Supabase** project zybndkyumrxhpyxwlrvo (org "Chain Grid", eu-west-1), public URL and key in online.config.json. Claude
  deploys through the Supabase connector: apply_migration; deploy_edge_function "game", verify_jwt false, with index.ts,
  core.ts, accounts.ts and rng.ts as text and the other engine files by sha256 reference. Deploy the function whenever
  the Daily's rules or anything it uses change (the free game is not checked by the server). The workspace can't reach supabase.co: test locally with tools/dev-server.ts; the "live" job in
  GitHub Actions checks the real thing after each release with a throwaway player.

## Commands
- `npm run dev` local dev server · `npm run check` type-check + tests · `npm run build` production build
- `npx vite-node tools/dev-server.ts` local stand-in for Supabase
- `npm run dashboard` rebuilds the dashboard data files (then upload them to the dashboard artifact)
- Deploy: push to `main` → GitHub Actions runs checks, publishes https://loaidarsa.github.io/chain-grid/, then "live" checks it (also that the doors that should be shut are shut)

## How Claude works on this repo
1. Read `ROADMAP.md` to see the current milestone; pick the next unchecked item.
2. Engine change → write/adjust tests first, then code. `npm run check` must pass before every commit.
3. UI change → run the build and look at it (Playwright screenshot at 1280px and 390px, or Chrome).
4. Small, descriptive commits straight to `main` (solo project). Never commit secrets.
5. After deploy, check that the "live" job is green; if a browser is available, also play a round on the live link.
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
