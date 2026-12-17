# Roadmap

Goal metric before spending effort on growth: **D1 retention ≥ 35%**.

## Milestone 1: Playable web game (live: https://loaidarsa.github.io/chain-grid/)
- [x] Pure, tested game engine (board rules, chains, fair dealer, undo, daily seed)
- [x] Playable UI with animations, sound, mute, best score
- [x] Daily mode + spoiler-free share text
- [x] Placeholder rewarded ad for undo
- [x] Auto-deploy to GitHub Pages
- [x] Fit the whole game in one screen on a ~700px-tall laptop viewport
- [x] Addictive-but-fair update: levels (pace), hot streak, particles, floating points, level-up, unlocks, new best, haptics
- [x] Suspense update: rocks with countdown + revealed landing square, smashing, 5 levels, danger mode, heartbeat
- [x] Balance simulator (`npm run sim`)
- [x] Step-up update: growing board (5→6→7), goals with rewards, Hammer/Swap tools, perks, rock storm, trophies
- [x] Loai playtest → simplify: collection instead of trophies, Combo naming, icons, Bomb, reward fly-in
- [x] Home screen, picture tutorial (before/after mini boards), Guide panel, clearer Swap icon
- [x] v2: wave pacing, edge-creep rocks, charged tools, neighbour Swap, Supernova, new perks, focused screen + pause menu
- [x] Loai playtest v2 → much slower rocks, Fever mode, adaptive music, Journey map (5 worlds + Summits, 150 prebuilt levels)
- [x] v4: designed levels (rules + rhythm + simulated difficulty), 200 levels, hearts, Hard/Super Hard, star chests, tile themes
- [x] Star zones in the level queue (3-star budget vs spare tiles), spare-tile finale, calmer win screen
- [x] Goal card before every level (merges world intro and Hard banner), honest "So close!" fail screen with goal progress
- [x] Win screen: one big button (Next) and two small ones; game screen drops repeated tile count and par line
- [x] Difficulty pass levels 61–90 (plus a longer search for levels that almost never give 3 stars)
- [x] Rock fix (any merging tile breaks a touching rock), first Hard at level 9, simpler home with Settings
- [x] Designed levels: all 200 rebuilt backwards from their solution as symmetric patterns, star targets on every level (replaces the 91–120 pass)
- [x] Difficulty pass levels 31–60 (star targets with floors, longer search where off target)
- [x] Difficulty pass levels 1–30: measured with `npm run difficulty`, 3-star targets per slot, rebuilt 3–30; tips on hand-made levels
- [x] Home: removed the stats row (stars on the Journey button, day streak on the Daily card)
- [x] Level recipes for worlds 1-5: new goals (clear to one, glow pictures, orders), numbered rocks, rooms, first-time tips
- [x] Long levels with one goal per world + guided first levels (all 200 rebuilt)
- [ ] Testers play the new start (levels 1-10): do they get it without help? Is it fun?
- [x] Swipe & Chain prototype (swipe.html) to test a new core move
- [x] Loai compared the two: Swipe is "by far better" → it is the main game (index.html); old modes at classic.html
- [x] Swipe Daily: 40 swipes, same tiles for everyone, 3 star lines from a fixed bot, share text, resumable
- [x] Home screen for the swipe game (Play, Daily card, how to play, sound)
- [ ] Remove the classic tap-to-place game (classic.html, main.ts, Journey/levels, hearts, chests, level builder) and
      move the no-rigging test to the swipe engine; refresh the dashboard for the swipe game
- [ ] Later: incoming row of rocks on a countdown (Brick Out), "hand of 3" choose-the-order tiles (Block Blast)
- [ ] Loai playtests the designed levels; next candidates: new world mechanics (frozen tiles, wild tiles, swap levels) for levels 201+, real player attempt data to retune targets

## Milestone 2: Make it ours and make it stick
- [x] Twist chosen: rocks + growing board + goals/perks ("survive and grow")
- [ ] Theme pass (candidates from research: real-world satisfying themes, e.g. cafe, garden, crafts)
- [ ] Distinctive theme, name and logo (rename from working title "Chain Grid" if needed)
- [x] First-time tutorial (3 cards) + How to play link
- [x] Daily streak counter (in label, game-over and share text)
- [x] Daily puzzle: crafted, solver-verified, par + stars, weekday difficulty, hint via rewarded ad, countdown
- [ ] Juice pass 2: tile slide-in animation, better sound design, tune level thresholds after playtests
- [ ] Settings: sound, music, reduced motion, colour-blind friendly tile palette

## Milestone 3: Measure
- [ ] Privacy-friendly analytics (sessions, D1/D7 retention, where players quit)
- [ ] Privacy policy page
- [ ] 20+ friends/classmates playtest; collect feedback

## Milestone 4: Web launch and money
- [ ] CrazyGames SDK integration (ads + their requirements), submit for Basic → Full launch
- [ ] TikTok carousel routine (daily puzzle screenshot + hook)
- [ ] Payment setup (bank that receives USD wires)

## Milestone 5: Android
- [ ] Wrap with Capacitor, AdMob rewarded ads behind `AdProvider`
- [ ] Google Play account; closed test with 12+ testers for 14 days
- [ ] Store listing, screenshots, launch

## Later
- iOS, publisher pitch if metrics are strong, real predictive features only once there is data
