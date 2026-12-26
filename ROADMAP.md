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
- [x] Daily made a game of skill (play until stuck, extra tiles); free game: mashing no longer pays (Dec 25)
- [x] Rocks with a number: the hits they need (Loai's rule, Dec 26)
- [x] Full security check: names, floods, passwords, page lock, pipeline (Dec 26)
- [ ] Loai: switch on "Require current password" in Supabase; decide if the code should be public
- [ ] A human check (CAPTCHA) for new players, once there is real traffic
- [x] Two gifts won by long chains (hammer, bomb) and waves that grow longer (Dec 26)
- [ ] Count gifts in the anonymous statistics, to compare with the lab
- [x] Finished games send anonymous numbers (game_stats)
- [ ] After ~200 real games: compare game_stats with the balance lab
- [x] Accounts: name + password, progress follows the player, sign out, change password, delete
- [ ] Google sign-in: ready in the code, needs switching on in Supabase (Loai), then a test
- [ ] Free-game leaderboard? (Loai decides; today it is a personal best only)
- [ ] Extras like undo, studied first (bot sims + fairness): which extras, how earned, effect on the Daily

## Milestone 2: Make it ours and make it stick
- [x] Twist chosen: chain reactions on top of swipe-merge
- [x] Clean, familiar look with its own icon and share picture (the tile-floor theme was tried and dropped)
- [ ] Loai picks one of three looks (Clean, Night, Bright); remove the others
- [x] Rewards: 8 tile sets (records, days in a row), last week's top three wear a crown
- [ ] Final name ("Chain Grid" is a working title)
- [x] How to play card; Daily day streak (home chip + share text)
- [x] Struck-tile sounds, music with a hand drum that follows the waves
- [x] Settings: sound, music, vibration, less motion; an easy-to-read tile set for colour-blind players
- [x] Plays offline

## Milestone 3: Measure
- [x] Anonymous game numbers; do people come back (days since first game)
- [x] Privacy page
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
