# Chain Grid: project memory for Claude

Read this first in every session. It is the shared brain of the project.

## Who does what
- **Claude is the only developer.** Claude plans, codes, tests, deploys and keeps these docs current.
- **Loai (repo owner, LoaiDarsa) is the product owner.** He plays builds and approves direction.
  He is new to coding, so explain changes in plain language, show results (live link, screenshots),
  and ask him only for decisions that are his: product direction, money, accounts, anything public or irreversible.

## What we are building
A quick (2–4 minute), fair, ad-supported merge puzzle for university students and office workers.
- Core loop: place the given tile on a 5×5 board; 3+ touching equal tiles merge into one tile of value+1
  at the placed cell; merges can chain. Board full = game over.
- Suspense: from Level 2, rocks drop on a schedule (countdown + landing squares revealed ahead). A merge smashes
  rocks touching the square where the merged tile lands. 7 levels; L6 storm (2 rocks/move), L7 mega storm (3).
  Danger mode at ≤5 empty squares.
- Growth and choices: the board grows 5×5 → 6×6 (L3) → 7×7 (L5); each growth offers 3 perks (pick 1).
- Goals: short targets with a move deadline; every goal pays a tool (Hammer, Bomb 3×3, Swap) that flies into the
  toolbar. Long-term layer: the "Your tiles" collection (1–9). In-game streak is called **Combo**.
- Entrance: a home screen (logo, animated demo, one big Play button, 3 stats). Tutorial = before/after mini boards.
  Side panel: This run, Your tiles, Guide (icon legend). Fair-dealer note is a small line under the panel.
- Keep it simple: Loai found trophies/double streaks confusing. Every helper has one icon (`src/ui/icons.ts`) used
  everywhere. Add new UI only when it earns its space.
- Hook: **Daily puzzle** (same tile sequence for everyone, seeded by local date) + Wordle-style share text.
- Money: **rewarded ads** (player's choice: undo/continue), later capped interstitials and a "remove ads" purchase.
- Positioning: **"Fair dealer."** After the Oct 2026 Block Blast teardown (pieces rigged around ad value),
  honesty is our selling point.
- Not original as a mechanic (Triple Town 2010; number versions exist, e.g. Number Merge Master on Y8).
  Our edge is daily + share + fairness + feel + a distinctive theme. Never copy another game's look.

## Non-negotiable principles
1. **The dealer is fair.** Tiles come only from the published `STAGES` schedule (by deal index) + the seeded RNG. Never let board, score,
   history, spend or ads influence what is dealt. Rocks use their own RNG stream and land on a uniformly random
   empty square, never an adversarially chosen one. Goals and perk offers use a third stream (goalRng).
   Hammer, Bomb and Swap are earned in play only and never change what the dealer deals. The "no rigging" test in `tests/engine.test.ts` must stay.
2. **No dark patterns.** Rewarded ads are opt-in. No fake scores, no forced losses, no hidden difficulty.
   Any adaptive help must be disclosed to the player.
3. **Not aimed at children.** Design and market for 13+ / adults (Google Play Families policy otherwise applies).
4. **Engine stays pure.** `src/engine/*` has no DOM, no `Math.random`, no globals. All game rules are unit-tested.

## Architecture
```
src/engine/   pure game logic (rng, dealer, board rules + growth, goals, perks, game state + undo, share text)
src/ui/       browser-only helpers (ads interface, analytics, effects, icons, mini boards, storage, tutorial)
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
- `npm run sim` balance simulator: bots play thousands of games; use it before changing `STAGES` or rock rules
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
