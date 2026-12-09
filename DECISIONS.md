# Decisions log

Newest first. Each entry: what we decided, why, and what would make us revisit it.

## 2026-12-09: Pace via published levels, hot-streak multiplier, celebrations
- Levels: deal-index schedule in `STAGES` (L1 = 1s/2s only, L2 adds 3s at deal 18, L3 adds 4s at deal 45,
  L4 more 4s at deal 75). Start easy for quick early wins, then the board fills faster. Depends only on how
  many tiles were dealt, never on the player, so the fair-dealer promise and the no-rigging test still hold.
  The full schedule is shown in the Fair Dealer panel.
- Hot streak: merging on consecutive moves multiplies points ×1, ×1.5, ×2, ×2.5, ×3 (cap). Rewards skill and rhythm.
- Rewards: floating points, particles, level-up banner + confetti, "new tile unlocked" (lifetime collection),
  mid-game "new best", daily streak (also in share text), haptics on Android.
- Revisit after playtests: level thresholds, 4s odds, streak values.

## 2026-12-09: Tech stack is Vite + TypeScript, no framework
Small, fast, runs in any browser, easy to wrap for Android later (Capacitor). Game logic lives in a pure,
unit-tested engine so rules can't silently break. Revisit if we need heavy animation (consider PixiJS).

## 2026-12-09: Web first, hosted on GitHub Pages, public repo
Free, instant shareable link, no app-store gate (Google Play requires a 14-day / 12-tester closed test for
new personal accounts). Web portals like CrazyGames come next for players and ad revenue share.

## 2026-12-09: Fair dealer with published odds
Tiles come from a published odds schedule and a seeded RNG only (see the levels entry above for current odds). Never adjusted by player data or ads.
Why: ethics, legal safety, and differentiation after the Block Blast teardown (Oct 2026).

## 2026-12-09: Monetization starts with opt-in rewarded ads (1 undo per game)
Rewarded video pays the most and players don't resent it. Interstitials later, capped, never in first sessions.

## 2026-12-09: Audience is 13+ (university students, office workers)
Avoids Google Play Families policy constraints on ads; matches "play on a break" use.

## 2026-12-09: Working title "Chain Grid"
Core mechanic is a known one (Triple Town lineage). We will add a twist and own theme before launch.
