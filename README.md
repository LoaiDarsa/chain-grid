# Chain Grid

A quick, fair merge puzzle. Place tiles on a 5×5 board: three or more matching numbers that touch merge
into the next number up, and merges can chain. Fill the board and it's over.

**Play:** https://loaidarsa.github.io/chain-grid/

- **Daily puzzle:** everyone gets the same tiles today. Share your result without spoilers.
- **Levels, rocks and streaks:** starts easy, then rocks start falling faster every level. Merge next to a rock
  to smash it. Merge on moves in a row to multiply points.
- **Fair dealer:** tiles are random with a fixed, published odds schedule per level. Nothing is rigged.

## Develop
```bash
npm install
npm run dev     # local server
npm run check   # type-check + tests
npm run build   # production build in dist/
```

Pushing to `main` deploys automatically. See `ROADMAP.md` for what's next and `DECISIONS.md` for why.
