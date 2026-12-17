# Chain Grid

A quick, fair merge puzzle. Swipe to slide every tile on a 4×4 board: two equal numbers that meet merge into the
next number, and a fresh merge touching an equal number keeps going: a chain reaction. No swipe left? Game over.

**Play:** https://loaidarsa.github.io/chain-grid/

- **Daily:** everyone gets the same tiles today. 40 swipes, score as much as you can, three stars to aim for.
  Share your result without spoilers.
- **Free game:** play until the board locks up; beat your best.
- **Fair dealer:** tiles come from a shuffled bag that always holds the same tiles (six 1s, four 2s, two 3s), and
  each new tile enters by a fixed rule you can see. Nothing is aimed at you.

## Develop
```bash
npm install
npm run dev     # local server
npm run check   # type-check + tests
npm run build   # production build in dist/
npm run sim     # bots play many games to check the balance
```

Pushing to `main` deploys automatically. See `ROADMAP.md` for what's next and `DECISIONS.md` for why.
