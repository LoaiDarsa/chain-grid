# Decisions log

Newest first. Each entry: what we decided, why, and what would make us revisit it.

## 2026-12-26: Full security check (asked for by Loai)
Checked: database rights and live settings, the server function, accounts, the page, saved data, dependencies, the whole code
history (gitleaks and by hand), the release pipeline, a day of server logs. No secrets in the code or its history, no sign of
abuse, no way for a player to read or change tables, other accounts or scores. Found and fixed:
- **Names that look the same.** "Loai" with an invisible character, or with a Cyrillic o, or with a capital i for the L, could be
  taken by someone else and looked identical on the leaderboard. Invisible characters, mixed look-alike alphabets and piled-up
  marks are refused; other look-alikes count as the same name. Cost: "Ali" and "All" can't both exist.
- **Floods.** Anyone could send statistics without end until the free database was full. Requests are counted per address (a
  scrambled form, kept briefly), per player and per day; messages are cut off at 200 KB.
- **A guest's hidden id** could be looked up by name, and in theory be used to block them from adding a password. Now the answer
  for a guest is the same as for a name nobody has.
- **Passwords.** Changing one needs the current one; passwords known from leaks are refused (Have I Been Pwned, which only gets 5
  characters of the scrambled form; Supabase's own version of this check needs a paid plan).
- **The page** tells the browser to run only its own code and to talk only to our server (tested by forcing code into it).
- **The pipeline** gave every job the right to publish, used steps that others could change under us, and had a (never used) step
  that would have kept a key to all of Loai's Supabase projects on GitHub. Only the publishing job may publish now, steps are
  pinned, packages can't run install scripts, and that step is gone.
- **Test tools** with known holes (never part of the game) were updated: 0 known vulnerabilities.
- The database starts new tables and functions closed, and unused rights and one old function were shut.
Known limits, accepted for now: a determined cheater can let a program play the Daily, or see the day's tiles on a second
device first; the rules are followed, so the server can't tell (`profiles.hidden` takes someone off the boards). On the free
plan an attack can make the online part unavailable, never cost money; the game itself keeps working. All of Loai's
github.io pages share one browser storage: a domain of our own solves that.

## 2026-12-26: Two gifts and longer waves (Loai's ideas, tested first)
All numbers: scripts/balance/gifts.c, 2,500 games per player type (beginner / regular / skilled / expert).
- **Longer calm and rush.** Loai suggested about +10 s and +5 s. Adding that to every wave (24 and 21 swipes) made the game worse:
  9% of beginners lost before their first level up (2% before), usual levels fell from 4 / 7 to 3 / 5, and blind mashing
  scored as much as a beginner (1.01×). Instead each wave is longer than the last: calm 14, 17, 20, 23, 26; rush 16, 18, 20, 22,
  24. The first rush and level come as early as before, and from the fifth wave on he has his +10 s and +5 s. An extra tile now
  comes every 5th rush swipe (was 4th) and the beat speeds up by 12% per wave (was 10%).
- **Gifts are earned, not drawn.** Loai suggested a 5% chance. A dice roll breaks our own rule (features follow rules), and a gift
  nobody can aim for teaches nothing. Chains turned out to be the natural measure: a ×4 chain happens in 23 to 27% of a
  beginner's or regular player's rushes, a ×5 chain in 3 to 6% of their games: the 5% he had in mind, without dice. Players who
  hunt for chains get the bomb in up to 27% of games; that is skill, and it stays once per game.
- **What they do.** Hammer: breaks every rock (it answers the rocks, so it is understood at once). Tried and dropped: removing
  one tile or the smallest number, both of which made strong players' games 22 to 50% longer. Bomb: clears all but the biggest
  tile; clearing that one too made no difference to the balance and felt like a punishment.
- **Never lost with a useful gift in hand:** the game waits for the tap. Letting it go off by itself also helped blind mashing.
- **Result, before → after:** 3.8 / 6.1 / 10.9 / 13.0 → 4.3 / 6.9 / 12.0 / 16.0 minutes; usual level 4 / 7 / 14 / 19 → 4 / 6 / 11 / 17
  (the waves are longer); usual top tile 10 / 13 / 19 / 24 → 10 / 13 / 18 / 22; mashing 0.79 → 0.87× a beginner. The order holds
  with players who choose better or worse than assumed.
- Not in the Daily: everyone there has the same tiles, and gifts would change what the star lines mean. Rules version 5.
- Revisit when real games show how often gifts are won (the statistics don't count them yet).

## 2026-12-26: Rocks: the number is the hits they need (Loai's idea)
- Loai did not understand how stones broke ("only a chain beside one"). His rule: a rock shows how many hits it needs; every
  merge right beside it is one hit, and every link of a chain is another. It is live as he described it.
- Two things came out of the lab (scripts/balance, 1,000 games per player type). A limit of 3 hits: without it, a rock left
  from a high level needs 10 or more, and the usual level of an expert falls from 20 to 12 (Loai agrees: "too big and
  stupid"). And rocks never merge with each other, because a merge that made a rock need MORE hits made no sense.
- Game lengths and top tiles stay the same (3.8 / 6.4 / 11.1 minutes, tiles 10 / 13 / 19). Mashing scores 0.76× a casual
  player (0.63× before): still a losing strategy.
- Free rules version 4; unfinished free games start again. The Daily has no levels, so no rocks.

## 2026-12-26: The tile-floor look is out; a clean, familiar look instead
- Loai: "UI is terrible. This is extremely weird. You walked completely opposite of AI based UI. Not that much."
- Back to the structure he had called "perfect till now" (centred title, big Play, Daily card, three buttons, score card),
  with a different finish: no purple, glows or dashed lines; solid tiles, plain cards, line icons, one font (Rubik).
- Lesson: his "less like an AI" meant less of the generic signs, not a radical theme. Big visual changes are shown as
  options first. Three looks are live to compare: Clean (default, follows the phone's dark mode), Night, Bright.
- Tile sets keep their ids and goals; names and colours changed (Classic, Easy to read, Ocean, Citrus, Neon, Mono, Berry,
  Gold). Rules, accounts and leaderboards are untouched.

## 2026-12-25: Release version (Loai: "full check… finish sign-in, leaderboard, rewards, dynamics… less like an AI")
- **Daily rules replaced.** 40 swipes for the highest score was mostly luck: nobody could lose, so a skilled player beat a
  regular one only 51% of the time and blind swiping beat a regular one 36% (scripts/balance/daily.c, 50 days, 40 plays
  each). Now: play until stuck, extra tiles on a fixed schedule. Skilled beats regular 87%, regular beats casual 70%, blind
  beats regular 6%. 3–5 minutes. Days turned out equally hard, so star lines are fixed (10/18/28 thousand) and the
  gentle/medium/tough days are gone.
- **Free game: mashing no longer pays.** With the Dec 20 rules, blindly repeating down-left-down-right scored 1.44× a casual
  player (mash.c); Dec 20 had tested only one mashing pattern. Now stones break only beside a chain, the rush brings an
  extra tile every 4th swipe, and the beat is slower for people (1.1 s): mashing gets 0.6× a casual player, while lengths and
  top tiles of real play stay the same (final.sh, five conditions). Same bag as the Daily.
- **Leaderboard.** What was odd: a test player was first; names could be copied; a guest whose browser dropped the sign-in
  sent scores under a nameless account; it ranked luck (above). Fixed: test players hidden (not deleted), unique names,
  daily_board() with ties by who got there first, player count, last week's crowns, week dates, and a line saying that the
  free-game record is personal.
- **Accounts:** name + password on Supabase Auth without email, because mail needs a paid domain and mail service. Google
  is prepared and appears when switched on. Revisit when there is a domain.
- **Rewards:** tile sets and the weekly crown only. No milestones page, no difficulty modes (one board stays comparable).
- **Look:** cement-tile floor; wall colour as the tempo signal, replacing pills, glow and banners over the board.
- Bugs fixed on the way: score lost when leaving during the last animation or starting a new game mid-run; "No more moves"
  shown when the beat ended the game; swipes now count while the finger still moves; board hidden while paused; phone
  held sideways; the back button left the game; sound stayed off after the phone slept.

## 2026-12-17 (evening): Swipe & Chain becomes the main game
- Loai played both: "this new swipe mode is by far better than the last one. i want it the main mode".
- Step 1 (done): the main link (index.html) opens Swipe & Chain. The tap-to-place game (Journey, Daily, Endless,
  hearts, chests) moved untouched to classic.html, linked as "Classic modes", so nothing is lost while we rebuild.
  swipe.html forwards to the main page so old tester links still work.
- Next: agree with Loai what of the classic layer comes over to the swipe (daily, levels, home screen, hearts,
  chests), then rebuild it around the swipe move. Fair-dealer rules carry over: the bag and the entry rule never
  look at the board in a way that aims for or against the player.

## 2026-12-20 (night): Balance study, then endless levels, one drop per swipe, waves of 47
- Loai: "not easy and boring, and not hard where you always reach the same place… study carefully and test a lot".
- Method (scripts/balance/): the engine ported to C (check.c replays 3,000 games of the real TypeScript engine: 0
  differences in ~250k steps); four simulated players (new, regular, skilled, master) with move quality and a
  think-time model against the beat (time pressure makes choices sloppier; misses drop tiles). The "new" player
  matches the 15 real free games Loai's friends played on Dec 17 (median ~16k vs bot ~19k on the same rules).
- Targets: game length new 3–5 min, regular 6–9, skilled 9–13, master 12–18 (90th percentile ≤ 25); each step up in
  skill scores ≥ 1.4–2× more and makes a higher top tile; no wave holds > 30% of a player's deaths; ≥ 12% of games
  reach 1.5× the player's own median (room to beat your record); most deaths in build-up/rush; few first-wave losses.
- Finding: today's rules were fine for new and regular players but had a ceiling for skilled ones (good and expert
  both ended on a 15 tile in waves 11–14; expert only 1.26× good) and a bunching of regular players at waves 6–8,
  where the levels stopped (6-7-8). Removing the beat's floor made it a pure speed wall (everyone of one skill dies
  at the same minute), so the beat keeps a floor; the ceiling goes instead.
- Searched ~1,400 rule sets (bag, wave length and shape, beat start/speed-up/floor, level cap, drops per swipe), the
  best ones re-tested with slower (×1.25) and faster (×0.8) players and with sloppier/sharper choices.
- Chosen: waves of 47 swipes (calm 12, build-up 10 at 2.2 → 1.3 s, rush 20 at 0.9 s ×0.9 per wave down to 0.3 s,
  breather 5); levels never stop (no top level, so no ceiling: new tiles keep catching up with your big ones);
  at most one tile drops per swipe (being slow costs one tile, never a pile); free-game bag five 1s, four 2s, three
  3s. The Daily keeps its rules (PLAIN_RULES, six/four/two) so its scores and star lines don't change.
- Result (2,000 games each, normal speed; before → after): chance to beat 1.5× your median: new 24% → 15%, regular
  2% → 14%, skilled 7% → 22%, master 12% → 29%; median top tile new/regular/skilled/master 10/13/15/15 → 10/13/19/24;
  biggest share of deaths in one wave 23/24/20/10% → 26/11/9/8%; median minutes 4.4/8.4/14.4/16.0 → 3.8/6.6/11.1/13.6.
  Button-mashing in the rush is useless (2.2 min). Holds under all five test conditions; weakest spot: very slow
  skilled players (P1.5× 8%, same as before). Superhuman-fast bots can last 25+ minutes at the 0.3 s floor.
- Free games saved under the old rules start fresh (FREE_RULES_VERSION). Revisit with real data: log each free game's
  swipes, drops, wave and minutes once analytics are wired, and compare with the lab's curves.

## 2026-12-20: UI pass ("fix the UI everywhere")
- Audit of every screen at 390×844 (light + dark) and 1280×800. Fixed: How to play overflowed phones with its button
  unreachable (cards now scroll; How to play rewritten as short rows with small pictures); the board now fills the
  space between the score bar and the controls (container query), bigger on phones and desktop; the phase line is a
  coloured pill (Calm / Build-up / RUSH / Breather) with "Level · best" on the right; the score pop sits under the
  score; home is centred with real Leaderboards / How to play buttons; the Daily card says "Done · next Daily in …"
  once played; dark mode lifts dark panels off the dark background.

## 2026-12-18 (15:15): Waves with a beat: calm → build-up → RUSH → breather
- Loai: "100 is too much. still too easy… we need this rush… it builds up, goes fast, a lot of rush, then calms down",
  like Piano Tiles. Research: Piano Tiles builds intensity with tempo and speeds up at checkpoints; intensity ramps
  need rest ("if it's always eleven, eleven becomes five").
- Turn-based swipes have no tempo, so the build-up and rush get a beat: wait too long and the next tile drops in by
  itself at a fixed spot (top row, nearest the middle; marked on the board). Same tiles as always (drops use the
  same bag); only the timing is the player's. Waves of 60 swipes: calm 20, build-up 15 (2.2 → 1.3 s), rush 20 (1.0 s,
  ×0.88 per wave, min 0.55 s, points ×2), breather 5 (clock stops, level up, stones as before).
- Bots with modelled missed beats (casual misses 15% build / 40% rush; tidy 5% / 20%): casual 145 swipes / 30k / 9
  (yesterday 162 / 16k / 8: dies sooner, usually in a rush); tidy 344 / 139k / 12; tidy is ×4.6 a casual player.
  Without misses waves are easy (336 swipes): the clock is the difficulty, by design.
- The Daily keeps the plain rules (no levels, no waves, no clock); its regression test still pins 3,235 / 2 stars.

## 2026-12-18 (13:30): Levels rebalanced: slower, and leftovers become stones
- Loai after playing: "the idea is perfect but you made it a lot easier… keep giving small numbers… stay harder but
  avoid the ceiling".
- Bots (casual / tidy player): yesterday 16k / 24k, both stuck at 8; first levels version 60k / 90k (too easy).
  Keeping small tiles while adding bigger ones made it HARDER than yesterday but kept the ceiling (12–13k, tile 8):
  while 1s keep coming the board must keep room for every small value below your big tile — that is the ceiling.
  So the floor still rises, but slowly, and leftovers are no longer free: they become stones that break only when
  you merge right next to them. Every 100 swipes + stones: 28k / 77k, tiles 9 / 11 (up to 14 with 6 levels);
  a tidy player now gets 2.7× a casual one (yesterday 1.5×). Loai picked "Balanced: stones" over "Hard: they stay"
  (16k / 28k). Shipped: every 100 swipes, 6 levels, stones.

## 2026-12-18: Levels in the free game (Loai: yes)
- Built: every 50 swipes new tiles step up by one, 4 levels (up to 4-5-6); a new level starts a fresh bag; tiles below
  the new lowest value pop away for points. Plus the corner tip (2048's trick) and personal record tiles.
- Tuning on the real engine (casual / average bots, 150 games each): the clean switch makes games longer than the
  study's copy did (there, old-bag tiles kept coming after a level-up and got stranded). Chose every 50, 4 levels:
  casual ~264 swipes / ~60k points / tile 11 (yesterday 162 / 16k / 8); average ~349 / ~88k / 12. Skill still
  matters most through the corner strategy (expert ×7.5), as in 2048; the tip teaches it.
- The Daily is unchanged (40 swipes; regression test pins the live Dec 17 run at 3,235 / 2 stars).
- Daily-only boards went live as a new SQL function daily_leaderboard() next to the old one: Supabase's approval
  prompt for replacing the old one could not be shown in Loai's app, and adding a function deletes nothing.

## 2026-12-18: Study: "everyone stops at the same score"
- Loai: big tiles (6–9) stay and fill ~40% of the board while only 1–3s arrive, so everyone ends at about the same
  score and, with no progress, people stop playing.
- Research: 2048 has the same shape (new tiles are 2 at 90% / 4 at 10%); players progress by learning the corner +
  snake strategy and chasing milestones (512 → 1024 → 2048 → keep going). Threes! deals bonus cards that scale with
  the highest card (from 48, high/8, about 1 in 21 moves). Triple Town gives helpers (wild crystal, a bot that removes
  a piece).
- Bot study (scripts/variants/clog-sim.ts on a copy of the engine; casual / average / 2048-style expert):
  today 162 / 226 / 1209 swipes, 16k / 24k / 145k points: the depth is there (expert ×9) but an average player only
  gets ×1.5 over casual. Candidates: 2048-like bag doubles game length; no 3s similar; Threes bonus makes it harder
  and shorter; cashing in big tiles at 8 kills the "bigger number" goal; growing to 5×5 makes games endless.
  Best: RISING BAG by swipe count (every 60 swipes new tiles step up: 1-3 → 2-4 → 3-5 → 4-6) with leftover tiles
  below the new lowest value clearing for points: 169 / 270 / 1039 swipes, 23k / 54k / 329k; average ×2.3 casual;
  same game length for casual; tiles reach 10–14. Depends only on the swipe count (fair-dealer rule).

## 2026-12-17 (23:15): Every leaderboard is about the Daily
- Loai: "today's daily is diff from weekly leaderboard and all time. this will mess with the users" (the tabs ranked
  the Daily on one tab and the free game on the others).
- He chose: Today = today's Daily score; This week = total of the week's Dailies; All time = total of all Dailies.
  Everyone plays the same games, so the comparison is fair, and totals reward coming back every day.
- Free game: personal best only (no public board). It stops sending runs; free runs already stored stay hidden.
- Also fixed: a Daily finished before picking a nickname is now sent once the player has one.

## 2026-12-17 (night): Sign-in and leaderboards on Supabase
- Loai chose Supabase (over Firebase, whose server code needs the paid Blaze plan, and CrazyGames' own leaderboard,
  which is invite-only, one weekly board, CrazyGames site only). PlayFab was ruled out: its free tier dropped to
  1,000 lifetime players in March 2026. Supabase free: 50,000 monthly players, no card; free projects pause after a
  week with no activity (one click to resume).
- Sign-in: guest first (anonymous account, made only when the player picks a nickname), "save my account" later.
- Boards: today's Daily (first finished try), free game this week (ISO week, UTC, resets Monday), free game all time;
  each player's best counts once.
- Anti-cheat by design: the game is deterministic, so the server replays the swipes and computes the score itself.
  Editing a score is impossible; what is left is playing well (or a bot playing for you), as in any score game.
- Secrets: the Supabase access token lives only in GitHub's secret store; the URL and publishable key are public by
  design and committed in online.config.json.
- Privacy: only nickname and scores are public; a privacy policy page is needed before wider launch.
- Live (Dec 17, 22:45): project in its own "Chain Grid" organization (Loai's old organization was blocked by the free
  project limit, which counts every Owner/Admin's projects). Tested end to end from the live site: the server's
  replayed scores matched the game's (Daily 3,235 / 2 stars; free game 7,225).

## 2026-12-17 (late): The dashboard follows the swipe game
- Replaced the Journey/hearts/chests datasets and page with: free-game balance (casual and careful bots, 300 games
  each), the Daily's star lines and both bots' scores for the next 14 days, analytics events, roadmap, changes.
- Finding for the "extras" study: a casual bot's free game lasts ~161 swipes (~4 min), but a careful bot's lasts
  ~774 swipes (~19 min, top tile 11). The free game only fits the 2–4 minute goal for new players; good players
  need something that ends or escalates a game. Over the next 14 Dailies a casual bot averages ~1.9 stars.

## 2026-12-17 (late): The tap-to-place game is removed
- Loai: "clean up". Deleted the classic page and everything only it used: its UI, engine (board, dealer/waves,
  rocks, perks, tools, Journey and its 200 levels, hearts, chests, the puzzle Daily, share), the C level builder,
  the old simulators and tests, and the old control panel. All of it stays in git history.
- Kept: the seeded RNG, the swipe engine and Daily, effects, icons, analytics (events now match the swipe game),
  the ad interface and the music module (for later), and the tile colours (moved to src/ui/tiles.ts).
- The "no rigging" guarantee moved to the swipe dealer: three different play styles on the same seed must be dealt
  the same tiles in the same order, and every bag must hold exactly six 1s, four 2s and two 3s.
- The game's files got their plain names: src/main.ts and src/styles.css.

## 2026-12-17 (night): Home + Daily for the swipe; the classic game goes
- Loai chose what comes over: Home screen and Daily only (not Journey levels, not hearts/chests); Daily first;
  the old tap-to-place game is removed soon.
- Daily goal, chosen from a bot sim, not the first idea: "make a 7 in the fewest swipes" barely separates a casual
  player from a careful one (36–44 vs 41–60 swipes; it mostly counts how many tiles have arrived, and chains don't
  help). "Score as much as you can in 40 swipes" does (casual ≈ 80% of careful) and rewards chains, our twist.
- Star lines come from a fixed bot playing the same day's game and seeing only the board and the next tile (it
  assumes a 1 for the tile after). 3 stars = 85% / 92% / 100% of its score (Mon–Tue / Wed–Fri / weekend);
  2 stars = 75% and 1 star = 50% of the 3-star line, rounded to 50. Shown before you start.
- One counted try a day (the deck is the same for everyone, so retries would just be memorising it). The run is
  saved as its list of swipes, so leaving or reloading resumes it.
- The classic link was taken off the main page; classic.html stays reachable by address until the cleanup.

## 2026-12-17: Find the fun first: a Swipe & Chain prototype
- Loai, after testing: "I don't like the game... the idea is great, but the user experience is not good." His
  answers: most moves feel pointless, too much thinking, nothing satisfying happens, confusing.
- My read: for days we changed the levels, never the core move (tap a square, drop one tile, wait for three to
  match). His favourite games make something big happen on every move.
- Decided (Loai): test one new core move before rebuilding anything: Swipe & Chain, a separate page
  (swipe.html, engine src/engine/swipe.ts, tests tests/swipe.test.ts, sim scripts/swipe-sim.ts).
  - Swipe slides all tiles; two equal numbers merge into the next one (once per swipe). Our twist: a fresh merge
    that touches equal numbers chains, wave after wave. Next tile shown; tiles from a shuffled bag (six 1s, four 2s,
    two 3s); the new tile enters on the edge you swiped away from, nearest its middle (fixed rule, never aimed).
  - 4×4 chosen by simulation: ~160 swipes a game (2-3 min), half the swipes merge, a chain every 4th swipe
    (no chains: ~100 swipes, never a chain; 5×5: 600-1000+ swipes, far too long).
- Loai: show on the board where the next tile will come in. Since it depends on the swipe, a small copy of the
  next tile peeks in at each edge beside the exact square it enters on that swipe; while dragging, that one grows
  and the others fade; the tile then slides in from there.
- Next: Loai and testers play swipe.html against the current game; if it wins, rebuild the game around it and
  keep the fair dealer, Daily, hearts, dashboard and level builder.

## 2026-12-16: Composed deals, tight budgets, tidy-board stars, a notch harder
- Ask (Loai): levels should feel random in their options but exactly what you expect for the level's difficulty;
  and tiles can be dumped in a corner without cost, which is a poor experience. Then: "step it up a bit".
- Research (in chat): bags stop streaks (Tetris 7-bag, Threes' 12-card deck); people prefer ~0.6 alternation, so
  pure random feels unfair; input randomness (seen before you decide) feels fair; match-3 difficulty comes from what
  is dealt (colors, drop chances) and bots; the pace breathes inside a level (Block Peak); Block Blast reads the board
  (we never do); Puzzledorf "everything has a purpose, no dead space"; Drop7 makes careless discs clog the well.
- Decided (Loai approved the recommendation):
  - Composed deal per level, never reading the board: warm-up (the numbers waiting on the board), build-up (the level's
    bag), rush (the bag one step up), finale (the bag). Each part from shuffled bags; no number three times in a row.
  - Tight budget: the deal carries 1.1-1.8x the value the goal needs (was 1.3-3.7x).
  - Tidy-board stars on every Journey level (Puzzle.tidy): stars count the tiles left on the board at the win
    (3★ ≤ t3, 2★ ≤ t2), set from the simulated player's wins. Header shows "Tiles on board" with the star marks;
    the level card says "leave N tiles or fewer"; level 3 explains it once. The Daily keeps moves-based stars.
  - Targets a notch harder (easy ~60%, medium 35-45%, Hard 20-30%, Super Hard ~10% for the simulated player).
- Not done (for later worlds, if needed): lonely tiles hardening into rock (Drop7), a hold slot (Triple Town).

## 2026-12-15: Long levels with one goal, and a guided start (testers: "boring", "lost with the goals")
- Feedback from Loai's testers: boring, and first-timers don't know what to do; the goal changes every level.
  Loai's answers: boring = too short / too easy, too much thinking, nothing exciting happens.
- What a first-timer saw: two paragraphs of rules, "par", stars and star zones before touching anything; levels of
  2-5 moves (~15 s) that are riddles, and 5 goal types + 4 elements inside 50 levels.
- Decided (Loai picked the recommended options):
  - Long levels (Candy Crush model): 10-24 moves (30 on 6×6), the next 3 tiles shown (Now + Next), "Moves left" and
    the stars you're still on track for in the header. A composed start board (mirrored pairs ready to merge), tiles
    from a fair bag (each bag the same tiles, shuffled once per level: same deal every replay, no droughts).
  - One goal per world for the first worlds: First Merges + Rock Garden "Make the target number", Rock Smash "Smash
    every rock", Light Up "Light every glowing square", then numbered rocks (Stone Wall) and walls (Rooms) as obstacles
    under "Make". Summit worlds: one goal per level (make, rocks, glow). Clear-to-one, orders and chains are retired
    from the Journey (still in the engine).
  - The target number climbs slowly (4s, then 5s, 6s on 6×6) with a ladder (2 3 [4]) that lights up as you build.
  - Guided levels 1, 2 (merge, chain), 21 (first rock), 31 (first glow): no card, a hand on the one square that works,
    one line above the board. Restart and Hint are hidden there. Other level cards: goal + "N moves", nothing else.
  - Win screen: "Done with N moves to spare" (no "par"). Home tagline: "Merge three equal numbers. Make the target."
- Builder: C "F" mode; the move limit is sized from the value a level needs (a tile of v is worth 3^(v-1) ones);
  star limits come from the simulated player's wins (3★ = the slot's 3-star share, 2★ part-way to its win rate).
  The simulated player for long levels keeps equal numbers together and is steadier (it was filling the board with
  lone tiles, which no person does).
- Revisit with real attempt data (analytics) once wired.

## 2026-12-15: Levels are recipes: a readable goal, one new element per world, a shape that comes from the goal
- Ask (Loai, after playing the symmetric levels): symmetry alone is not enough and can't be the idea of every level;
  the chain goal is not clear (suggested: clear the board down to one tile); study how Brick Out rows, Candy Crush
  and Block Blast define their levels instead of taking the first idea.
- Research (summarised in chat): Brick Out grows content by a formula you can feel (row strength = turn number,
  every 10th row doubled); Candy Crush fixes the objective first and introduces blockers on a "complexity staircase",
  each with a distinct behaviour that looks like what it does, hard levels followed by lighter ones; Block Blast's
  puzzle is space; Nintendo's level rhythm is introduce, develop, twist, conclude.
- Decided (Loai: "start", with my recommendations):
  - Goals players can see and count: Make a N, Smash every rock, Clear to one tile (replaces Chain N merges in new
    levels and in the Daily), Light every glowing square (pictures, like Candy Crush's jelly), Orders ("Make two 4s").
    Each shows a live counter (tiles left, rocks left, 3/7 lit, 1/2 made).
  - Board elements, one new per world: rocks (W2), glowing squares (W3), numbered rocks that take two hits (W4),
    walls that split the board into rooms (W5). The first level with a new goal or element shows a one-line tip.
  - Each world: learn (levels 1-6), twist with an older element (7-8), Super Hard (9), victory lap (10).
  - The board's shape comes from the goal: glow levels draw pictures (plus, T, arrow, heart, ring, H, stairs, bars),
    rooms put the mirror line through the door, rocks sit where the plan's merges hit them (found by replaying the
    plan), numbered rocks where two merges hit. Mirrors stay one composition among these. Tried boards with no
    structure at all: they looked random, so they're not used (the stairs picture is the one level with no mirror).
  - The simulated player now counts tiles on clear levels (a person aiming to clear wouldn't park tiles);
    clear levels get one extra spare tile.
- Rolled out on worlds 1-5 (levels 1-50) first so Loai can judge; levels 51-200 unchanged until then.
- Later candidates: a Brick Out style incoming row of rocks on a countdown; a Block Blast style "hand of 3" where
  you pick the order of the next three tiles.

## 2026-12-15: Designed levels: every level is built backwards from its solution, as a symmetric pattern
- Ask (Loai, after ~20 levels): a level is judged by the placement of its tiles as much as by its difficulty; "the
  user should feel the progress of difficulty, and also do not feel at all a randomness in the game". Pattern and
  difficulty get the same priority.
- Before: the builder scattered random tiles (by density), then filtered by the design rules and difficulty.
  Tiles often had no purpose and boards looked random.
- Now (`scripts/levelgen/levelgen.c`, `designed()`): a level starts from its plan.
  - The finale cell sits on the board's mirror line (left-right, top-bottom, half turn or a diagonal; 6×6 uses the
    diagonals). Each merge it needs is backed by supports: tiles already waiting, tiles you set down first (setup
    moves) or tiles earlier merges build. Supports come in mirror pairs, so both halves build toward the middle.
  - Only the tiles the plan needs are placed; the board must show at least as many tiles as there are moves. Rocks
    sit where the plan's merges smash them (one guards the finale). The queue is the plan's tiles in order.
  - The plan is replayed with the real rules; a candidate is dropped if anything merges by accident, the goal is
    reached early, the solver finds a shortcut, or a placed tile is parked.
  - Difficulty knobs, all rule-based: plan depth, setup moves (from world 1's Hard level), small chains inside the
    plan (world 3+), one symmetric decoy (world 3+, penalised so it appears only when a level needs the temptation),
    and the spare tiles: the rhythm again, the ending again, another shot at the finale tile, or the smallest tile.
  - The simulated player still picks, per level, the candidate closest to the slot's win and 3-star targets. All 200
    levels now have star targets (STAR_TUNED_UNTIL = 200); the rhythm holds in every world (report.tsv).
- Hand-made levels 1, 2 and 21 redrawn as mirror patterns with the same lessons (11 already was one).
- Tests: every board is symmetric; every starting tile is used by the par line (worlds 1–2: no exceptions; later at
  most one decoy of up to 4 tiles).
- Revisit when real players' attempt data shows levels off their slot's difficulty.

## 2026-12-14: Game icon (browser tab, home screen, install)
- Ask (Loai): put an icon for the game.
- Icon: the purple console with three mint "1" tiles and a glowing gold "2", the core rule (three merge into one
  bigger tile) in one picture. Readable down to 16px. Files in `public/`: icon.svg (source), favicon.ico
  (16/32/64), apple-touch-icon.png (180), icon-192/512.png, manifest.webmanifest (installable, standalone).
- It is a working icon: it gets redrawn if the game gets its final name and theme (ROADMAP, Milestone 2).

## 2026-12-14: Game dashboard (KPIs, charts, tables) replaces the control panel as the place to follow the game
- Ask (Loai): the control panel was too messy; he wants a dashboard with KPIs, lists, tables and charts to understand
  what is going on with the game.
- Built as a claude.ai Data dashboard (private): https://claude.ai/artifact/KGao3LN7wShPNwcW79zHBB
  KPIs (levels live, Hard + Super Hard, average win rate, levels off target, first chest level, Endless minutes,
  real player data: not yet), Journey difficulty chart (win vs plan per level), worlds table, levels that need a look,
  star chest timeline, themes check, hearts and prize rules, Endless game length chart, roadmap progress, recent
  changes, and the events the game will measure. Every number links to its source file.
- Data: `npx vite-node tools/dashboard/build-data.ts` (after `npm run sim 300 > /tmp/sim_now.txt`), then upload the
  files in tools/dashboard/out/ and point each dataset at them. Page source: tools/dashboard/index.html.
- Findings at build: Endless casual game ≈ 6.2 min (149 moves) since the rock rule change, above the 2–4 min goal;
  Pearl theme has neighbouring colours that look alike; no real player data until analytics is connected.

## 2026-12-14: Control panel (private claude.ai page) for prizes, themes, hearts and levels
- Ask (Loai): a separate admin site about prizes, awards and themes. He chose a design panel (tweak + simulate,
  Claude applies saved changes) plus player stats (simulated until analytics is connected).
- Page: https://claude.ai/artifact/RBeUY1zgYF8FqPfEp4hDDd (private to Loai). Source `tools/control-panel/`,
  rebuild data with `npx vite-node tools/control-panel/build.ts`, then republish index.html to the same artifact.
- Sections: chests & prizes (stars per chest, Hard/Super Hard weights, reward cycle, when chests and themes unlock
  for 3 player types), tile themes (edit colours, warns when neighbouring numbers look alike), hearts & hints
  (session simulator from measured win rates), levels (all 200 with measured win/3-star rates vs plan), players
  (simulated funnel, list of tracked events).
- "Save for Claude" writes `config/draft` in the artifact's database (owner-only). To apply: read it with db_get,
  change chests.ts / boardview.ts / lives.ts, run checks, deploy. Nothing reaches the live game without that step.
- Findings at build: the Pearl theme's neighbouring colours are too alike (tiles 1–2, 3–4 and more); a new player
  first runs out of hearts around level 9 (test player); first chest around level 13.

## 2026-12-14: Rocks break when any merging tile touches them; harder start; simpler home
- Ask (Loai, Dec 14): "In level 15 the rock was not breaking", "is it normal to be this easy until level 16?",
  "the main page is too messy with info. Make it simpler."
- Rock cause: not a code error but the rule. Only rocks touching the square where the merged tile lands broke.
  On level 15, 5 of the first moves merged a tile sitting right next to a rock and the rock stayed, which looks
  broken and contradicts our own "merge right next to a rock" text. Change: any rock touching any tile of the
  merging group breaks (engine `resolveAt` and the C builder). Test added with the exact level 15 board.
- Endless effect (`npm run sim`): rocks are easier, so games run longer. Casual median 133 → 149 moves, good
  183 → 241; danger moments 11% → 12% casual, 7% → 6% good. Kept for now.
  Revisit if real Endless runs feel too long; the rock pacing is the lever.
- Easy start: the greedy test bot can't plan ahead, so its win targets were too generous for a person who sees the
  whole queue, and world 1 had no Hard level (level 15 was the first). Change: world 1's 9th level is Hard
  (Super Hard still waits for world 3), easy levels aim for 64–74% bot wins (was 68–82%), medium 40–54% (was 42–62%).
  Hand-made teaching levels 1, 2, 11 and 21 unchanged. All 200 levels rebuilt (160 changed) and re-verified.
  Stars already earned stay.
- Home: one Play button (with the next level), two small cards (Daily, Endless), hearts and a settings button on
  top. Collection, how to play, themes, sound and music moved into Settings. Tagline and demo only on a first visit.

## 2026-12-14: Same difficulty pass for levels 61–90 (first three Summit worlds)
- Ask (Loai, Dec 14): smooth levels 61 to 90.
- Measured before: 3 stars random again (61, 62, 63, 65, 66, 72, 80, 82, 88, 89, 90 at 0–3%; 68 at 53%, 75 at 26% for a
  Hard level, 76 at 86%, 83 at 75%). Super Hard levels 69, 79 and 89 won 5–8% against ~16% targets.
- Change: `STAR_TUNED_UNTIL` = 90. The builder also searches longer when a level that should give 3 stars sometimes
  (target ≥ 8%) gives them less than a quarter as often as planned. That rebuilt medium levels 48, 68 and 88
  (0–2% → 6–11%); nothing else below level 61 changed, and 91–200 are byte-identical.
- After: intros 49–57%, breathers and victory laps 49–56%, easy 20–31%, medium 5–15% for 3 stars;
  Super Hard 69 and 89 now win 13% and 9%. Hard 65 still rarely gives 3 stars to the bot (1%).
- Revisit if: real attempt data disagrees, or when tuning levels 91+.

## 2026-12-14: Same difficulty pass for levels 31–60
- Ask (Loai, Dec 14): smooth levels 31 to 60 the same way.
- Measured before: wins matched the plan, 3 stars were random again (levels 32, 34, 35, 36, 37, 46, 48, 50, 60 at 0–4%;
  level 38 at 56%, levels 43 and 56 at 77–89%). Level 59 (Super Hard) won 6% against a 17% target.
- Change: `STAR_TUNED_UNTIL` = 60. Star targets get floors so later worlds keep their order (easy ≥ 25%, medium ≥ 12%,
  Hard 8%): without them, medium would have dropped below Hard by world 6. The builder searches 4× longer when a
  star-tuned level is still far off (two goals plus chains are rare shapes). Levels 1–30 and 61–200 are byte-identical.
- After: intros 55–62%, breathers and victory laps 50–58%, easy 22–32% for 3 stars; level 59 wins 16%.
  Still stingy for the bot: medium 48 (2%) and Hard 55 (2%); both need a planned chain, which the bot doesn't do.
- Revisit if: real attempt data disagrees, or when tuning levels 61+.

## 2026-12-14: Smoother difficulty for levels 1–30: every slot gets a 3-star target too
- Ask (Loai, Dec 14): smooth the difficulty.
- Measured (`npm run difficulty`, 1000 simulated tries per level): win rates already matched the rhythm, but 3-star
  chances were random. Some easy, breather and victory levels were almost never 3-starrable (levels 4, 6, 10, 12, 16:
  0–3%), while some medium levels were very easy (level 7: 43%, level 17: 53%). Level 29 (Super Hard) won only 5%.
- Change: the level builder now aims at a win rate and a 3-star rate per slot (`TARGET3` in `journey.ts`:
  intro 55%, easy 45%→, medium 22%→, Hard 8%, breather 50%, Super Hard 3%, victory 50%) for levels 1–30
  (`STAR_TUNED_UNTIL`). Levels 3–30 were rebuilt (hand-made levels unchanged); levels 31–200 are byte-identical.
- After: breathers and victory laps are 41–54% for 3 stars, medium levels 16–27%, Hard 7%, level 29 wins 19%.
  Stars already earned on a rebuilt level stay saved but now belong to a new puzzle.
- Level 21 (hand-made chain lesson) still measures ~42% for the bot, which doesn't plan chains. Instead of changing
  the lesson, hand-made levels now show their one-line tip on the goal card (it existed but was never shown).
- Revisit if: real attempt data disagrees with the bot, or when tuning levels 31+.

## 2026-12-14: Win screen down to one big and two small buttons; game screen says each thing once
- Ask (Loai, Dec 14): build round 3, the cleaner win and game screens.
- Comparison: Candy Crush's level win has one main button; Block Blast keeps its screens minimal.
- Level win: "Next: level N", then [Replay for 3 stars / Play again] and [Journey map]. Share and Home are gone
  from level wins (Home is one tap away on the map; sharing stays on the Daily, which is the shared hook).
  Daily win: Copy result to share, then [Try for 3 stars] while stars are missing, otherwise [Play Endless], and [Home].
- Game screen: dropped "N tiles left" next to the goal (the star zones show every tile left and what it's worth) and
  shortened the bottom line on levels to "Level N" (the goal card and zones already say what 3 stars take).
- Revisit if: players ask how to share a level result, or how many tiles are left.

## 2026-12-14: Goal card before every level, honest "So close!" fail screen
- Ask (Loai, Dec 14): build the next round after star zones.
- Comparison: Candy Crush opens every level with a small card (level, goal, target) and, on a fail, shows how far
  each goal got. Near-miss feedback is a big part of why people press "try again", but only when it is true.
- Change: every Journey level opens with one card: Level N, its goals with icons, "3 stars in P moves", your best
  stars if you've played it. A Hard / Super Hard level gets a coloured frame and its star weight on the card (this
  replaces the old banner). A new world's first level shows the world intro on the same card, so there is still
  only one popup. Retry skips the card.
- Fail screen: each goal shows real progress (best tile, best chain, rocks smashed, with a bar), read from
  `goalProgress()` in the engine. For "Make a N" it counts the biggest tile a merge built, not a dealt tile:
  a 3 dealt onto the board is not one step from a 4. The title says "So close!" only when every goal was at most one step short
  (`soClose()`, tested); otherwise it says "Out of tiles!" / "Board full!" as before. No fake near-misses.
- Revisit if: players skip the card without reading (then shorten it), or "So close!" shows too often to mean anything.

## 2026-12-14: Star zones in the level queue, spare-tile finale, calmer win screen
- Problem (Loai, Dec 11): levels end with tiles still waiting. Measured: all 200 levels deal par + spare tiles,
  656 of 1,475 shown tiles are never placed when played at par. The spares are deliberate (room for mistakes).
- Comparison: Candy Crush shows "moves left" as a budget and turns leftover moves into a Sugar Crush finale;
  King varies difficulty (hard then lighter) and keeps levels short. Block Blast keeps the screen minimal.
- Change: the queue is grouped into star zones (first `par` tiles = 3 stars, next 2 = 2 stars, rest = 1 star,
  `starZones()` in the engine, tested on all levels). A zone dims once used up. On a win, every unused tile pops
  off the queue with a rising note, then the stars land one by one. Level win screen: one main button (Next),
  share is a small secondary button, the share text preview is hidden (still copied). Daily keeps share as main.
- No change to levels, stars, chests or the dealer.

## 2026-12-11 (night): Designed levels, hearts, Hard levels, star chests
Loai: levels feel weird (place a 1 and a 2 anywhere, then one move finishes it); wants thought in every level and a
calculated progression; asked whether replays should repeat; undo/restart too easy, maybe lives.
Audit of the old 150 levels: 112 had "parked" tiles (placed but never merged), 27% of all solution moves were
filler, 39 levels had only one merging move. Level 1 was 2 parked tiles + 1 real move.
Research: Candy Crush fixes each level's layout and goals but shuffles candies per attempt (its board refills by
luck); 5 lives, 1 per 30 min, lost on fail or quitting after a move. Royal Match: learning boards → hard spike →
super-hard crescendo → easy bonus level; Hard/Super Hard marked in the UI with bigger rewards; difficulty measured
by attempts. Loai chose: **lives**, **same puzzle on every replay**, **Hard & Super Hard levels**, **star chests**.
- **Level design rules** (checked by the builder and again by tests): solvable at par; every tile in the par line
  takes part in a merge (no parked tiles); nothing finishable in one move; Super Hard and victory levels end with a
  chain; par is the minimum (wide-beam recheck in C and in the TS engine).
- **Rhythm per world**: intro, easy, easy, medium, Hard, breather, medium, medium, Super Hard, victory lap.
  First Hard in world 2, first Super Hard in world 3. Targets are success rates of a simulated player (greedy with
  noise, 400 attempts): intro 92%, easy ~80→68%, medium ~62→42%, Hard ~36→22%, breather 86%, Super Hard ~20→10%,
  victory 88%. Result (200 levels): intro 91%, easy 72%, medium 50%, Hard 28%, breather 86%, Super Hard 9%,
  victory 84%; only level 69 is >12 points off (Super Hard, 4%).
- **Level builder** in C (`scripts/levelgen/levelgen.c`, run by `npm run levels`): hundreds of candidates per level
  with symmetric board shapes (holes) and mirrored rocks; ~3 min for 200 levels on 2 cores. Levels 1, 2, 11, 21
  are hand-made (`src/engine/handmade.ts`). Report per level in `scripts/levelgen/report.tsv`.
- **Same puzzle every replay**: a planning puzzle with the whole queue visible is like Sudoku; learning it is part of
  the game, and friends compare the same level.
- **Hearts**: 5; lose one on failing, or restarting/leaving after placing a tile (asks first); closing the page
  mid-attempt counts too. 1 heart per 20 min; an opt-in ad gives one. Never sold. Endless and Daily stay free.
  No undo in Journey or Daily (Daily restarts are free but counted as tries in the share text).
- **Hard / Super Hard**: red / purple nodes and frame; their stars count ×2 / ×3 toward chests.
- **Star chests**: every 30 chest stars; fixed cycle (odd: 2 hints + 1 heart; even: 1 hint + full hearts + a tile
  theme). Themes: Candy, Ocean, Sunset, Forest, Neon, Pearl. Hints from chests are used before ads.
- TOTAL_LEVELS = 200, no runtime level generation; new levels ship in updates ("new worlds on the way" at the end).

## 2026-12-11: Journey map, Fever mode, much slower rocks
Loai: rocks still too fast; wanted a progression that keeps players coming back and another step up in intensity.
He chose **Journey map** (progression) and **Fever mode** (intensity).
- **Rocks**: waves 1–2 now drop ~3 rocks each (was ~0.7 rocks per move overall). Pressure builds from wave 3:
  Build-up every max(5−w, 2) moves; Rush every 3 → 2 → 1 moves; 2 per drop from wave 5, 3 from wave 7.
  Simulations showed slow rocks alone make games endless (merge-3 cleans the board), so rocks still end the game,
  just later; quiet phases got shorter (Calm 6/4/3, Breather 3) so peaks come sooner.
- **Tile odds** are now one published formula, `oddsFor(d)`: tiles 1..3+d, each number 0.7+0.04d times as likely
  as the one below. Later waves deal a wider spread. Shown in the pause menu as before.
- **Fever**: merge on 3 moves in a row → Fever: points and Supernova charge ×2 until a move without a merge.
  Fire glow, embers, "FEVER ×N" badge, and the music jumps to its fastest layer. Pure skill/risk, no dice.
- **Music**: synthesized live (Web Audio, no files): calm/breather soft, Build-up adds hi-hats, Rush adds kick and
  16th notes, Fever is fastest with a lead. Puzzles get a gentle loop. Separate Music on/off toggle.
- **Journey**: worlds of 10 levels: First Merges (make N), Rock Garden (smash rocks), Chain Reaction (chains),
  Wide Open (6×6), Double Trouble (two goals), then endless Summits mixing everything. Each world opens with a
  one-card intro of its new idea. Levels are a pure function of their number, solver-verified, 1–3 stars by par.
  Levels 1–150 are prebuilt (`npm run levels`, 31 KB) so they open instantly on phones; all 150 hit their
  difficulty band. Next level unlocks when the previous is solved (no lives, no energy, no paywall).
- **Home**: Journey is the main button ("Journey · Level N"), then Endless, then the Daily card. First visit's
  "Play" goes straight to level 1 (the gentlest possible start), Endless shows its tutorial on first play.
- Sim (1,000 games/bot): casual median 134 moves, good 183; Fever 1.6–2.5 times a game for bots that don't aim
  for it. Revisit length once real players report (Journey covers the short-session need).

## 2026-12-10: v2: waves, rule-based rocks, charged tools, Supernova, daily puzzle, focused screen
Loai's playtest: rocks too fast and placed at random; Swap should trade two board tiles; Daily didn't feel daily;
Endless should breathe ("start slowly, then a huge rush, then pace down, then up again, gradually harder"); the info
around the board was messy; perks were silly; tools should be earned by a logic; wanted a board-clearing special.
His rule: "randomness for the user experience, not randomness in how the code generates features".
Choices he made: Daily = crafted puzzle board; Swap = neighbours only; rocks = creep in from the edges;
tools = charge from actions.
- **Pacing = waves** (heartbeat pacing, as in Left 4 Dead's director / Uncharted's peaks and valleys):
  Calm (no rocks) → Build-up → Rush (fast rocks, hardest tiles) → Breather (no rocks, easy tiles), repeat; each wave
  tightens. Fixed by deal index only, so still a fair dealer and fully shown in the pause menu. Board grows to 6×6 at
  wave 2 and 7×7 at wave 4 (each with a perk).
- **Rock rule** (replaces "uniformly random empty square"): rocks land on the first empty square of a fixed order,
  outer ring first, clockwise from a corner chosen by the seed. Never looks at tile values, never aims at the player.
  A ghost rock + countdown badge shows the exact square in advance.
- **Tools charge from actions**: Hammer 3 charges (1 per rock smashed), Bomb 2 (1 per chain merge), Swap 10 (1 per
  merge). Max 3 each. Goals removed. **Swap** trades two neighbouring squares (tile–tile or tile–empty, never rocks)
  and merges right away.
- **Supernova**: wipes the whole board; every tile scores value² × 15, rocks 25. Charge: +1 per merge, +2 per chain
  merge, +(Combo−1) per Combo move. Costs 20, then +15 each use, so it is a planned big moment, not a panic button.
- **Perks** now change how you play: Chain Reactor, Rock Crusher, Second Wind (one free Supernova when the board
  fills), Long Breather, Nova Core, Merge Master (4+ merges jump two numbers).
- **Daily puzzle**: date-seeded 5×5 board, the whole tile queue visible, one goal (smash every rock / make N /
  chain N merges in one move; rotates by day). A beam-search solver proves each puzzle solvable and sets par;
  difficulty follows the week (Mon–Tue gentle, Wed–Fri medium, weekend tough), like NYT puzzles.
  Stars: 3 at par, 2 within par+2, 1 otherwise. Free undo/restart; optional rewarded-ad hint shows one solving move.
  Streak counts days solved. 90 simulated days: no fallbacks, worst build ~1s (cached per day).
- **Focused screen**: only the console. Pause menu holds Restart, Home, How to play, Sound, Guide and the
  fair-dealer schedule. Stats, collection and the daily card live on Home. Phase/perk banners are a slim strip over
  the top bar, never over the board. Taps during animations are buffered (one tap).
- **Balance** (`npm run sim`, 1,000 games/bot): casual median 96 moves (p10 78, p90 117), good median 138
  (p10 101, p90 179); 46–64% of games end during a Rush. Rocks dropped ~68 / 148 per game; tools earned per game
  ~2 / ~4 each; Supernovas 0.9 / 1.5. Revisit with real player data (games may be ~1 min longer than v1).

## 2026-12-09: Home screen, picture tutorial, Guide panel
Loai: the tutorial's "empty square" looked wrong and the rock card implied rocks merge; asked for tool explanations
on the side instead of the fair-dealer box, and for an entrance screen informed by other games.
- **Research**: Wordle's title screen is a one-line description, a Play button, and the puzzle's date and number.
  Apple's game design guidance: the play/start call to action should be the most dominant element of the main menu.
  GameAnalytics: first-time players want to start right away (skip menus on first play); the opening screen should
  give a taste of the game's look, ideally reusing simplified gameplay.
- **Home screen**: logo, one-line pitch, an animated 3×3 demo of a chain merge and a rock, one big Play button.
  First visit shows only Play (then the tutorial). Returning players see Play Daily #N (or "again" with today's best
  and a countdown to the next Daily), Endless, and three stats: best score, days in a row, tiles collected.
  A game in progress shows "Continue". The header logo returns home; the Daily/Endless toggle was removed.
- **Tutorial**: every lesson is a tiny before → after board that looks like the real one, with a yellow tap ring.
  The rock card shows the rock disappearing (smashed), and says rocks never merge.
- **Guide card** replaces the Fair dealer card: icon + one line for Hammer, Bomb, Swap, Rock, Red square, Combo, Goal.
  The fair-dealer promise and the odds table moved to a small expandable line under the panel.
- **Swap icon** redrawn as two numbered tiles with an arrow swapping them (it read like glasses before).

## 2026-12-09: Simpler screen, icons for everything, exciting rewards
Loai's playtest: trophies and "weird streaks" felt complicated; rewards weren't exciting; suggested icons for
helpers (like Brick Out does) so players learn them by sight.
- **Removed trophies (15).** Replaced by a single "Your tiles" collection (tiles 1–9, locked ones shown with a lock).
  Making a new tile was already the strongest moment; now it's the long-term goal too.
- **One word per streak.** In-game multiplier is called **Combo** and only appears (flame badge by the score) while
  active. The daily streak only appears on the game-over screen and share text as "N days in a row".
- Fewer stats (no longest chain), shorter goal text, shorter fair-dealer text, dropped the Big Merges perk and the
  "merge 4+ at once" goal.
- **Icons**: one hand-drawn SVG per tool, goal kind, perk, rock and combo (`src/ui/icons.ts`), used on buttons, goal
  bar, perk cards, banners and the tutorial.
- **New tool: Bomb** (clears a 3×3 area; can rescue a full board). Goals now always pay a tool: 40% Hammer,
  40% Swap, 20% Bomb (the big prize). Toolkit gives one of each.
- **Reward moment**: "You won a Bomb!" banner with the icon, then the icon flies from the goal bar into its toolbar
  button with sparkles and a chime.
- Tools made games longer, so a Level 7 "mega storm" (3 rocks every move, from deal 105) caps marathon runs;
  Level 6 storm moved to deal 80. Sim (600 games, both bots use rescues): casual median 82 moves, good median 129.

## 2026-12-09: Step-up update: growing board, goals, tools, perks, trophies, rock storm
Loai asked for (1) a grid that grows over time and (2) small periodic targets, with features chosen from research.

**Research takeaways that drove the design**
- Goals on several time horizons keep players: short (this minute), medium (this session), long (weeks). "Density of
  goals" means there is always an achievable next goal (ironSource LevelUp; Game Developer on casual puzzle events).
- Daily missions should be gameplay-based, with rewards shown up front (Deconstructor of Fun, Sep 2024).
- Earned boosters feel more meaningful than bought ones (Yu-kai Chou, booster design).
- Simple puzzles stick because of visible progress, "almost solved" tension, control plus uncertainty, and losses
  that feel like the player's own fixable mistake (PocketGamer.biz, 2026).
- "Pick 1 of 3 upgrades" (Balatro-style) makes each run feel different; it's spreading into casual puzzles.
- Juice: rising pitch on combos, a short hit-stop on big moments, numbers that tick up.
- Streaks work through loss aversion, but players hate losing them unfairly.

**What we built**
- Growing board: 5×5 → 6×6 at Level 3 → 7×7 at Level 5. New squares pop in; it's a relief moment.
- Perks: each growth offers 3 of 6 perks for the rest of the run (Rock Breaker, Streak Shield, Slow Rocks,
  Big Merges, Lookout, Toolkit). Offers come from the seeded goal stream, so Daily players see the same choices.
- Goals: a short target every few moves (make a N, smash rocks, chain, big merge, streak, score, free squares) with a
  move deadline and a visible reward (Hammer, Swap or points). Generated by level from their own RNG stream.
- Tools (earned, never bought): Hammer smashes any rock or tile, even on a full board (a "second chance" moment);
  Swap trades Now and Next. Max 3 each. Neither changes what the dealer deals.
- Rock storm: Level 6 drops 2 rocks every move, both revealed in advance, as the run's climax.
- Trophies: 15 lifetime goals (tiles, boards, storm, rocks, goals, day streaks), stored per browser.
- Juice: score counts up, hit-stop on chains, queued banners so announcements never overlap.
- Rock Breaker originally smashed around the whole group; simulation showed +45 moves for a good player, so it now
  smashes diagonally from the landing square only.

**Balance (npm run sim, 600 games per bot):** casual median 73 moves (~3 min), good median 126 (~5 min), every good
game reaches the storm; goals completed ~60–67%. Revisit with real player data.

## 2026-12-09: Suspense update: rocks, smashing, faster curve, danger mode
Loai's playtest: "still slow, too many 1s, no suspense." Diagnosis: nothing threatened the player.
- **Rocks** start at Level 2 and drop every 6 → 4 → 3 → 2 moves (L2→L5). A countdown chip shows "Rock in N";
  the landing square (uniformly random among empty squares) is revealed 2 moves ahead and pulses red.
  If the player fills it, a new square is revealed. Rocks use a SEPARATE random stream, so they can never
  change the tiles dealt (tested).
- **Smashing**: a merge smashes rocks touching the square where the merged tile lands (+25 each).
  We first tried "touching any tile of the group" but simulation showed it was too easy (good bot: 103+ moves).
- **Curve** (STAGES): L1 0 (1/2/3, no rocks) · L2 deal 10 · L3 25 · L4 45 (5s appear) · L5 70. Fewer 1s throughout.
- **Danger mode** at ≤5 empty squares: red pulse, heartbeat sound, "Danger: N squares left!".
- Faster merge animations.
- Simulation (`npm run sim`, 2,000 games per bot): casual bot median 55 moves (~2.5 min), good bot median 85
  (~4 min), 92% of good games reach Level 5. Revisit with real player data.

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
