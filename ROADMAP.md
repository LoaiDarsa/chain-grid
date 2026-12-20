# Roadmap

Goal metric before spending effort on growth: **D1 retention ≥ 35%**.

## Milestone 1: Playable web game (live: https://loaidarsa.github.io/chain-grid/)
History (Dec 2026): the first game was tap-to-place (5×5, match 3, rocks, perks, tools, Journey of 200 levels,
hearts, chests). Testers and Loai found it not fun; it was removed on Dec 17 (it stays in git history).
- [x] Swipe & Chain prototype (swipe.html) to test a new core move
- [x] Loai compared the two: Swipe is "by far better" → it is the main game
- [x] Next tile peeks in at the edge where it will enter
- [x] Swipe Daily: 40 swipes, same tiles for everyone, 3 star lines from a fixed bot, share text, resumable
- [x] Home screen (Play, Daily card, how to play, sound)
- [x] Removed the tap-to-place game; the no-rigging test now checks the swipe dealer
- [x] Dashboard shows the swipe game (balance numbers, Daily star lines, roadmap, changes)
- [x] Leaderboards built: guest + nickname, today's Daily / this week / all time, server replays every run (Supabase)
- [x] Supabase project (own "Chain Grid" org, eu-west-1) set up via the connector: tables, leaderboard(), game function
- [x] Tested live: guest sign-in, nickname rules, cheated/unfinished/closed runs refused, Daily first try only, all 3 boards
- [x] Boards all about the Daily (Today / This week total / All time total); free game personal best only
- [x] Levels in the free game, corner tip, personal record tiles
- [x] Levels rebalanced (Loai: too easy): every 100 swipes, 6 levels, leftovers become stones
- [x] Waves with a beat (calm → build-up → RUSH ×2 → breather), timed drops, levels at each breather
- [x] Balance study (C lab + simulated players): endless levels, one drop per swipe, waves of 47, bag 5/4/3
- [ ] Log free-game length, waves, drops (analytics) to check the lab against real players
- [ ] "Save my account" (Google or email) so a guest account moves to another device
- [ ] Extras like undo, studied first (bot sims + fairness): which extras, how earned, effect on the Daily

## Milestone 2: Make it ours and make it stick
- [x] Twist chosen: chain reactions on top of swipe-merge
- [ ] Theme pass (candidates from research: real-world satisfying themes, e.g. cafe, garden, crafts)
- [ ] Distinctive theme, name and logo (rename from working title "Chain Grid" if needed)
- [x] How to play card; Daily day streak (home chip + share text)
- [ ] Sound and music for the swipe game (src/ui/music.ts is kept for this)
- [ ] Settings: reduced motion, colour-blind friendly tile palette

## Milestone 3: Measure
- [ ] Privacy-friendly analytics (sessions, D1/D7 retention, where players quit)
- [ ] Privacy policy page
- [ ] 20+ friends/classmates playtest; collect feedback

## Milestone 4: Web launch and money
- [ ] CrazyGames SDK integration (ads + their requirements), submit for Basic → Full launch
- [ ] TikTok carousel routine (Daily result screenshot + hook)
- [ ] Payment setup (bank that receives USD wires)

## Milestone 5: Android
- [ ] Wrap with Capacitor, AdMob rewarded ads behind `AdProvider`
- [ ] Google Play account; closed test with 12+ testers for 14 days
- [ ] Store listing, screenshots, launch

## Later
- iOS, publisher pitch if metrics are strong, real predictive features only once there is data
