# Decisions log

Newest first. Each entry: what we decided, why, and what would make us revisit it.

## 2026-12-09: Tech stack is Vite + TypeScript, no framework
Small, fast, runs in any browser, easy to wrap for Android later (Capacitor). Game logic lives in a pure,
unit-tested engine so rules can't silently break. Revisit if we need heavy animation (consider PixiJS).

## 2026-12-09: Web first, hosted on GitHub Pages, public repo
Free, instant shareable link, no app-store gate (Google Play requires a 14-day / 12-tester closed test for
new personal accounts). Web portals like CrazyGames come next for players and ad revenue share.

## 2026-12-09: Fair dealer with published odds
Tiles: 1 = 50%, 2 = 35%, 3 = 15%, from a seeded RNG only. Never adjusted by player data or ads.
Why: ethics, legal safety, and differentiation after the Block Blast teardown (Oct 2026).

## 2026-12-09: Monetization starts with opt-in rewarded ads (1 undo per game)
Rewarded video pays the most and players don't resent it. Interstitials later, capped, never in first sessions.

## 2026-12-09: Audience is 13+ (university students, office workers)
Avoids Google Play Families policy constraints on ads; matches "play on a break" use.

## 2026-12-09: Working title "Chain Grid"
Core mechanic is a known one (Triple Town lineage). We will add a twist and own theme before launch.
