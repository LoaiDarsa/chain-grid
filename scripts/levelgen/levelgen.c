/*
 * Chain Grid level builder (offline, used by `npm run levels`).
 *
 * Reads level specs (one per line) from stdin and writes the chosen puzzle
 * for each level to stdout. For every level it designs many candidates, each
 * built backwards from its own solution as a symmetric pattern (see designed()),
 * applies the design rules, measures difficulty with a simulated player, and
 * keeps the candidate closest to the level's targets.
 *
 * Design rules (a candidate is rejected if any fails):
 *   1. Solvable, with par (fewest moves found) inside the level's band.
 *   2. Every tile placed in the par solution takes part in a merge (no "parked" tiles).
 *   3. No goal can be finished in the first move.
 *   4. Boss and victory levels must end with a chain (2+ merges in the last move).
 *
 * The merge rules mirror src/engine/board.ts exactly; the TypeScript build
 * step replays every solution with the real engine to make sure.
 *
 * Input line:  level size kinds parLo parHi spare maxStart density rocks chain shape target needFinale seed target3 tech decoy sym rock2 mask
 *   target3: wanted 3-star rate of the simulated player
 *   tech: techniques the plan may use (0 givens + merges, 1 + setup moves, 2 + chains inside the plan)
 *   decoy: 1 = may add one symmetric decoy;  sym: preferred symmetry (0 ↔, 1 ↕, 2 half turn, 3 ⟍, 4 ⟋, 5 none)
 *   kinds: r rocks, m make, c chain, x clear to one, g glow, o order, ? any of r/m/c
 *   rock2: numbered (two-hit) rocks for a rock goal;  mask: picture for glow levels (-1 none)
 *   shape: 0 full, 1-6 cut holes, 7-12 walls inside the board (rooms)
 *   density is no longer used (the plan decides how many tiles a board shows)
 *   kinds: string of r (smash rocks), m (make N), c (chain N), ? (any) e.g. "m", "rm", "?"
 * Output line: level par success finale ngoals star3 sym decoys kind:val:n... | board | queue | solution | glow cells (or -)
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define MAXN 49
#define ROCK (-1)
#define VOID (-2)
#define ROCK2 (-3) /* numbered rock: two hits */
#define MAXQ 32
#define MAXG 2

typedef struct { int8_t c[MAXN]; } Board;
typedef struct { int kind; int val; int n; } Goal; /* kind: 0 rocks, 1 make, 2 chain, 3 clear, 4 glow, 5 order (val tile, n count) */

static int N, NN;            /* board side, cells */
static int nbr[MAXN][4], nnb[MAXN];

/* ---------- rng (mulberry32) ---------- */
static uint32_t rs;
static double rnd(void) {
  uint32_t t = (rs += 0x6D2B79F5u);
  t = (t ^ (t >> 15)) * (t | 1u);
  t ^= t + (t ^ (t >> 7)) * (t | 61u);
  return ((t ^ (t >> 14)) >> 0) / 4294967296.0;
}

static void setup(int n) {
  N = n; NN = n * n;
  for (int i = 0; i < NN; i++) {
    int r = i / n, c = i % n, k = 0;
    if (r > 0) nbr[i][k++] = i - n;
    if (r < n - 1) nbr[i][k++] = i + n;
    if (c > 0) nbr[i][k++] = i - 1;
    if (c < n - 1) nbr[i][k++] = i + 1;
    nnb[i] = k;
  }
}

/* ---------- rules (mirror of board.ts resolveAt) ---------- */
typedef struct { int steps; int smashed; int top; int tos[12]; uint32_t lit; } Res;
static int glowIdx[MAXN]; /* glowing square number of a cell, or -1 */
static int nglow;

static int group(const Board *b, int start, int *out) {
  int v = b->c[start];
  if (v <= 0) return 0;
  uint8_t seen[MAXN] = {0};
  int st[MAXN], sp = 0, n = 0;
  st[sp++] = start; seen[start] = 1;
  while (sp) {
    int x = st[--sp];
    out[n++] = x;
    for (int k = 0; k < nnb[x]; k++) {
      int y = nbr[x][k];
      if (!seen[y] && b->c[y] == v) { seen[y] = 1; st[sp++] = y; }
    }
  }
  return n;
}

/* Place tile at `at` (must be empty) and resolve merges. Each merge hits every rock touching its tiles once:
   a rock breaks, a numbered rock cracks into a rock. `smashed` counts hits. */
static Res place(Board *b, int at, int tile) {
  Res r = {0, 0, 0, {0}, 0};
  b->c[at] = (int8_t)tile;
  int g[MAXN];
  while (b->c[at] > 0) {
    int n = group(b, at, g);
    if (n < 3) break;
    int to = b->c[at] + 1;
    uint8_t hit[MAXN] = {0};
    for (int k = 0; k < n; k++) {
      if (glowIdx[g[k]] >= 0) r.lit |= 1u << glowIdx[g[k]];
      for (int j = 0; j < nnb[g[k]]; j++) {
        int y = nbr[g[k]][j];
        if (!hit[y] && (b->c[y] == ROCK || b->c[y] == ROCK2)) { hit[y] = 1; b->c[y] = b->c[y] == ROCK ? 0 : ROCK; r.smashed++; }
      }
    }
    for (int k = 0; k < n; k++) b->c[g[k]] = 0;
    b->c[at] = (int8_t)to;
    if (r.steps < 12) r.tos[r.steps] = to;
    r.steps++;
    if (to > r.top) r.top = to;
  }
  return r;
}

static int ngoals;
static Goal goals[MAXG];

/* Search/play state: bits 0-1 goals reached, 2-9 order counts (4 bits per goal), 16+ lit glowing squares. */
typedef uint64_t St;
#define DONE(st) ((int)((st) & 3))
#define CNT(st, k) ((int)(((st) >> (2 + 4 * (k))) & 15))
#define LIT(st) ((uint32_t)((st) >> 16))
static int tilesOn(const Board *b) { int n = 0; for (int i = 0; i < NN; i++) n += b->c[i] > 0; return n; }
static int rockHits(const Board *b) { int n = 0; for (int i = 0; i < NN; i++) n += b->c[i] == ROCK ? 1 : b->c[i] == ROCK2 ? 2 : 0; return n; }

static St advance(St st, const Board *b, const Res *r) {
  int done = DONE(st);
  uint32_t lit = LIT(st) | r->lit;
  int cnt[MAXG];
  for (int k = 0; k < ngoals; k++) {
    cnt[k] = CNT(st, k);
    if (goals[k].kind == 5) for (int s = 0; s < r->steps && s < 12; s++) cnt[k] += r->tos[s] == goals[k].val;
    if (cnt[k] > 15) cnt[k] = 15;
  }
  for (int k = 0; k < ngoals; k++) {
    if (done >> k & 1) continue;
    const Goal *g = &goals[k];
    int met = 0;
    if (g->kind == 0) met = rockHits(b) == 0;
    else if (g->kind == 1) { met = r->top >= g->val; for (int i = 0; i < NN && !met; i++) met = b->c[i] >= g->val; }
    else if (g->kind == 2) met = r->steps >= g->val;
    else if (g->kind == 3) met = tilesOn(b) <= 1;
    else if (g->kind == 4) met = nglow > 0 && lit == (nglow >= 32 ? 0xffffffffu : (1u << nglow) - 1);
    else met = cnt[k] >= g->n;
    if (met) done |= 1 << k;
  }
  St out = (St)done | ((St)lit << 16);
  for (int k = 0; k < ngoals; k++) out |= (St)cnt[k] << (2 + 4 * k);
  return out;
}
static int alldone(St st) { return DONE(st) == (1 << ngoals) - 1; }
static int hasEmpty(const Board *b) { for (int i = 0; i < NN; i++) if (b->c[i] == 0) return 1; return 0; }

/* ---------- beam solver (mirror of puzzle.ts solve) ---------- */
static int pairs(const Board *b) {
  int k = 0;
  for (int i = 0; i < NN; i++) {
    if (b->c[i] <= 0) continue;
    for (int j = 0; j < nnb[i]; j++) { int y = nbr[i][j]; if (y > i && b->c[y] == b->c[i]) k++; }
  }
  return k;
}
static int heur(const Board *b, St st) {
  int done = DONE(st);
  int h = pairs(b) * 4;
  for (int i = 0; i < NN; i++) h += b->c[i] == 0;
  for (int k = 0; k < ngoals; k++) {
    if (done >> k & 1) { h += 400; continue; }
    if (goals[k].kind == 0) {
      for (int i = 0; i < NN; i++) if (b->c[i] == ROCK || b->c[i] == ROCK2) {
        h -= b->c[i] == ROCK ? 60 : 120;
        for (int j = 0; j < nnb[i]; j++) h += b->c[nbr[i][j]] == 0;
      }
    } else if (goals[k].kind == 3) h -= tilesOn(b) * 25;
    else if (goals[k].kind == 4) h += __builtin_popcount(LIT(st)) * 60;
    else if (goals[k].kind == 5) h += CNT(st, k) * 80;
    else if (goals[k].kind == 1) {
      int top = 0, cnt = 0;
      for (int i = 0; i < NN; i++) if (b->c[i] > top) top = b->c[i];
      for (int i = 0; i < NN; i++) cnt += b->c[i] == top;
      h += top * 40 + cnt * 15;
    }
  }
  return h;
}

typedef struct { Board b; St done; int h; int8_t path[MAXQ]; } Node;
static Node *cur, *nxt;
static int W = 300;
#define HS 65536
static uint64_t hset[HS];

static uint64_t hashb(const Board *b, St done) {
  uint64_t h = 1469598103934665603ull ^ (uint64_t)done * 0x9E3779B97F4A7C15ull;
  for (int i = 0; i < NN; i++) { h ^= (uint8_t)b->c[i]; h *= 1099511628211ull; }
  return h | 1;
}
static int hinsert(uint64_t h) {
  uint32_t i = (uint32_t)(h >> 16) & (HS - 1);
  while (hset[i]) { if (hset[i] == h) return 0; i = (i + 1) & (HS - 1); }
  hset[i] = h; return 1;
}
static int cmpn(const void *a, const void *b) { return ((const Node *)b)->h - ((const Node *)a)->h; }

/* Returns length of a solution (path in out) or 0 if none within the queue. */
static int solve(const Board *start, const int *q, int qn, int width, int8_t *out) {
  int nc = 1;
  cur[0].b = *start; cur[0].done = 0;
  for (int d = 0; d < qn; d++) {
    memset(hset, 0, sizeof hset);
    int nn = 0;
    for (int s = 0; s < nc; s++) {
      for (int at = 0; at < NN; at++) {
        if (cur[s].b.c[at] != 0) continue;
        Board b = cur[s].b;
        Res r = place(&b, at, q[d]);
        St nd = advance(cur[s].done, &b, &r);
        if (alldone(nd)) {
          memcpy(out, cur[s].path, d); out[d] = (int8_t)at; return d + 1;
        }
        if (!hasEmpty(&b)) continue;
        if (!hinsert(hashb(&b, nd))) continue;
        if (nn >= width * 40) continue;
        Node *x = &nxt[nn++];
        x->b = b; x->done = nd; x->h = heur(&b, nd);
        memcpy(x->path, cur[s].path, d); x->path[d] = (int8_t)at;
      }
    }
    if (!nn) return 0;
    qsort(nxt, nn, sizeof(Node), cmpn);
    nc = nn < width ? nn : width;
    Node *t = cur; cur = nxt; nxt = t;
  }
  return 0;
}

/* ---------- design rule 2: no parked tiles in the solution ---------- */
static int parked(const Board *start, const int *q, const int8_t *sol, int n, int *finale) {
  Board b = *start;
  int origin[MAXN]; /* which move placed the tile now in this cell, -1 = start tile/merged */
  for (int i = 0; i < NN; i++) origin[i] = -1;
  uint8_t used[MAXQ] = {0};
  *finale = 0;
  for (int m = 0; m < n; m++) {
    int at = sol[m];
    origin[at] = m;
    /* replay merges step by step to see which placed tiles were absorbed */
    b.c[at] = (int8_t)q[m];
    int g[MAXN], steps = 0;
    while (b.c[at] > 0) {
      int k = group(&b, at, g);
      if (k < 3) break;
      int to = b.c[at] + 1;
      for (int i = 0; i < k; i++) for (int j = 0; j < nnb[g[i]]; j++) if (b.c[nbr[g[i]][j]] == ROCK) b.c[nbr[g[i]][j]] = 0;
      for (int j = 0; j < k; j++) { if (origin[g[j]] >= 0) used[origin[g[j]]] = 1; origin[g[j]] = -1; b.c[g[j]] = 0; }
      b.c[at] = (int8_t)to;
      steps++;
    }
    if (m == n - 1) *finale = steps;
  }
  int p = 0;
  for (int m = 0; m < n; m++) p += !used[m];
  return p;
}

/* ---------- simulated player: greedy-ish with noise, many attempts ---------- */
/* Returns the number of moves a win took, or 0 for a loss. */
/* How sloppy the simulated player is. Long levels use a steadier player: over 20 moves the same per-move
   slip adds up to far more mistakes than a person makes. */
static double noise = 22.0;
static int lastLeft = 0; /* tiles left on the board when the last playout won */
static int keepTogether = 0; /* long levels: the player keeps equal numbers together */
static int playout(const Board *start, const int *q, int qn) {
  Board b = *start;
  St done = 0;
  for (int d = 0; d < qn; d++) {
    double best = -1e9; int bat = -1;
    for (int at = 0; at < NN; at++) {
      if (b.c[at] != 0) continue;
      Board t = b;
      Res r = place(&t, at, q[d]);
      St nd = advance(done, &t, &r);
      double s = 0;
      s += 60.0 * r.steps + 25.0 * r.smashed + 300.0 * __builtin_popcount(DONE(nd) & ~DONE(done));
      s += 30.0 * __builtin_popcount(LIT(nd) & ~LIT(done));
      for (int k = 0; k < ngoals; k++) if (goals[k].kind == 5) s += 50.0 * (CNT(nd, k) - CNT(done, k));
      /* a player making a number aims for bigger merges */
      for (int k = 0; k < ngoals; k++) if (goals[k].kind == 1 && r.steps) s += 6.0 * r.top;
      /* a player clearing the board counts the tiles left */
      for (int k = 0; k < ngoals; k++) if (goals[k].kind == 3 && !(DONE(done) >> k & 1)) s -= 30.0 * tilesOn(&t);
      int same = 0, rockn = 0, occ = 0;
      for (int k = 0; k < nnb[at]; k++) {
        int v = b.c[nbr[at][k]];
        same += v == q[d]; rockn += v == ROCK || v == ROCK2; occ += v != 0 && v != VOID;
      }
      if (!r.steps) s += 14.0 * same + 4.0 * occ;
      if (keepTogether) {
        /* a player who keeps the board tidy: no tile dropped where nothing matches it, and a merge that lands
           next to its next partner is worth more */
        if (!r.steps && !same) s -= 18.0;
        if (r.steps) { int nx = 0; for (int k = 0; k < nnb[at]; k++) nx += t.c[nbr[at][k]] == t.c[at]; s += 10.0 * nx; }
        int empt = 0; for (int i = 0; i < NN; i++) empt += t.c[i] == 0;
        s += 2.0 * empt;
      }
      for (int k = 0; k < ngoals; k++) if (goals[k].kind == 0) s += 6.0 * rockn;
      if (!hasEmpty(&t) && !alldone(nd)) s -= 500;
      /* Gumbel noise: the player is good, not perfect */
      double u = rnd(); if (u < 1e-12) u = 1e-12;
      s += -log(-log(u)) * noise;
      if (s > best) { best = s; bat = at; }
    }
    if (bat < 0) return 0;
    Res r = place(&b, bat, q[d]);
    done = advance(done, &b, &r);
    if (alldone(done)) { lastLeft = tilesOn(&b); return d + 1; }
    if (!hasEmpty(&b)) return 0;
  }
  return 0;
}

/* ---------- designed candidates: every level is built backwards from its solution ---------- */
/*
 * A level starts as a plan, not as random tiles. The last move happens on a mirror line of the board
 * (the "finale cell"). Each merge it needs is backed by "supports": tiles that are already there (given),
 * tiles the player sets down first (setup moves), or tiles that earlier merges build (sub-plans). Supports
 * come in mirror pairs, so both halves of the board build toward the middle like twins. Only the tiles the
 * plan needs are placed, so every tile has a job. Rocks sit where the plan's merges will smash them.
 * Then the plan is replayed with the real rules; if anything merges by accident the candidate is dropped.
 */
static int shapeVoid(int shape, int i) {
  int r = i / N, c = i % N, m = N - 1;
  switch (shape) {
    case 1: return (r == 0 || r == m) && (c == 0 || c == m);                 /* cut corners */
    case 2: return N % 2 == 1 && r == m / 2 && (c == 0 || c == m);             /* side notches (odd boards) */
    case 3: return N % 2 == 1 && r == m / 2 && c == m / 2;                     /* hole in the middle */
    case 4: return N >= 6 && ((r + c < 2) || (r + (m - c) < 2) || ((m - r) + c < 2) || ((m - r) + (m - c) < 2)); /* diamond-ish */
    case 5: return N == 6 && (r == 0 || r == m) && (c == 2 || c == 3);       /* notches top and bottom */
    case 6: return (c == 0 || c == m) && (r == m / 2 || r == (m + 1) / 2) && N == 6; /* side notches */
    /* rooms: walls inside the board */
    case 7: return N % 2 ? c == m / 2 && r != m / 2 : c == 2 && r != 2 && r != 3;                /* two rooms side by side, a door between */
    case 8: return N % 2 ? r == m / 2 && c != m / 2 : r == 2 && c != 2 && c != 3;                /* two rooms one above the other */
    case 9: return N % 2 ? (r == 1 || r == m - 1) && (c == 1 || c == m - 1) : (r == 1 || r == 4) && (c == 1 || c == 4); /* four pillars */
    case 10: return (r == 1 || r == m - 1) && c >= 1 && c <= m - 1 && (N % 2 || c != 0);         /* two bars: three corridors */
    case 11: return N % 2 ? (c == m / 2 && (r <= 1 || r >= m - 1)) || (r == m / 2 && (c == 0 || c == m)) : 0; /* four rooms around a middle */
    case 12: return N == 6 && ((r == 0 && c == 5) || (r == 1 && c == 4) || (r == 4 && c == 1) || (r == 5 && c == 0)); /* diagonal wall ends */
    default: return 0;
  }
}

typedef struct {
  int level, size, parLo, parHi, spare, maxStart, rocks, chain, shape, needFinale, tech, decoy, sym, rock2, mask;
  double density, target, target3; char kinds[4]; uint32_t seed;
} Spec;

/* Symmetries: 0 mirror left-right, 1 mirror top-bottom, 2 half turn, 3 diagonal, 4 other diagonal, 5 none. */
#define NSYM 6
static int symOf(int t, int i) {
  int r = i / N, c = i % N, m = N - 1;
  switch (t) {
    case 0: return r * N + (m - c);
    case 1: return (m - r) * N + c;
    case 2: return (m - r) * N + (m - c);
    case 3: return c * N + r;
    case 4: return (m - c) * N + (m - r);
    default: return i;
  }
}
/* A symmetry fits a board shape if it maps the shape onto itself and has a cell of its own for the finale. */
static int symFits(int t, int shape) {
  int fixed = 0;
  for (int i = 0; i < NN; i++) {
    if (shapeVoid(shape, i) != shapeVoid(shape, symOf(t, i))) return 0;
    if (symOf(t, i) == i && !shapeVoid(shape, i)) fixed++;
  }
  return fixed > 0;
}

/* Pictures for "light the glow" levels: the plan is drawn inside the picture, and its squares glow. */
static const char *MASK5[][5] = {
  {"..#..", "..#..", "#####", "..#..", "..#.."}, /* 0 plus */
  {".....", ".###.", ".#.#.", ".###.", "....."}, /* 1 ring */
  {".....", ".#.#.", "#####", ".###.", "..#.."}, /* 2 heart */
  {"..#..", ".###.", "#.#.#", "..#..", "..#.."}, /* 3 arrow */
  {"#####", "..#..", "..#..", "..#..", "....."}, /* 4 T */
  {".#.#.", ".#.#.", ".###.", ".#.#.", ".#.#."}, /* 5 H */
  {"#...#", "#...#", "#...#", "#####", "....."}, /* 6 U */
  {"##...", ".##..", "..##.", "...##", "....."}, /* 7 stairs */
  {".....", "#####", ".....", "#####", "....."}, /* 8 two bars */
  {"..#..", ".#.#.", "#...#", ".#.#.", "..#.."}, /* 9 diamond (cells touch only through merges' neighbours) */
};
static const char *MASK6[][6] = {
  {"......", ".####.", ".#..#.", ".#..#.", ".####.", "......"}, /* 0 ring */
  {"##....", ".##...", "..##..", "...##.", "....##", "......"}, /* 1 stairs */
  {"######", "..##..", "..##..", "..##..", "......", "......"}, /* 2 T */
  {"..##..", "..##..", "######", "######", "..##..", "..##.."}, /* 3 plus */
  {"#.....", "#.....", "#.....", "#.....", "######", "......"}, /* 4 L */
  {".#..#.", "######", ".#..#.", ".#..#.", "######", ".#..#."}, /* 5 grid */
};
static int inMask[MAXN], maskOn, maskSize;
static void setMask(int m) {
  maskOn = m >= 0; maskSize = 0;
  for (int i = 0; i < NN; i++) {
    inMask[i] = 0;
    if (!maskOn) continue;
    char ch = N == 5 ? MASK5[m % 10][i / N][i % N] : MASK6[m % 6][i / N][i % N];
    inMask[i] = ch == '#';
    maskSize += inMask[i];
  }
}
static int maskFits(int t) { if (!maskOn) return 1; for (int i = 0; i < NN; i++) if (inMask[i] != inMask[symOf(t, i)]) return 0; return 1; }

enum { C_FREE = 0, C_GIVEN, C_SITE, C_SETUP, C_ROCK, C_VOID, C_DECOY };
static int role[MAXN], rval[MAXN], smap[MAXN];
static int finalOnly[MAXN]; /* plan cells that merge only in the last move */
static const Spec *S;
static int moves, subMax;

#define MAXNODE 48
typedef struct { int at, tile, steps, nk; int kid[12], twin[12]; } PNode;
static PNode pn[MAXNODE];
static int npn;

static int newNode(int at, int tile, int steps) {
  if (npn >= MAXNODE) return -1;
  pn[npn].at = at; pn[npn].tile = tile; pn[npn].steps = steps; pn[npn].nk = 0;
  return npn++;
}
static void addKid(int n, int a, int b) { PNode *p = &pn[n]; if (p->nk < 12) { p->kid[p->nk] = a; p->twin[p->nk] = b; p->nk++; } }
static void reserve(int c, int r, int v, int both) { role[c] = r; rval[c] = v; if (both) { role[smap[c]] = r; rval[smap[c]] = v; } }
static int isFree(int c) { return role[c] == C_FREE; }
static int adjc(int a, int b) { int dr = a / N - b / N, dc = a % N - b % N; return (dr * dr + dc * dc) == 1; }

/* Mirror image of a sub-plan (built on one side, copied to the other). */
static int mirrorTree(int n) {
  int m = newNode(smap[pn[n].at], pn[n].tile, pn[n].steps);
  if (m < 0) return -1;
  for (int k = 0; k < pn[n].nk; k++) { int c = mirrorTree(pn[n].kid[k]); if (c < 0) return -1; addKid(m, c, -1); }
  return m;
}

/* Choose the cells that will merge with a tile placed at x: 2 or 3 free cells, connected to x.
   twin = 0: x is on the mirror line, so the set must be symmetric. twin = 1: x has a mirror twin, so the
   set must stay on x's side (its mirror image is used by the twin). */
static int pickSupports(int x, int twin, int u, int *T) {
  int cand[24], nc = 0; uint8_t in[MAXN] = {0};
  in[x] = 1;
  for (int k = 0; k < nnb[x]; k++) { int y = nbr[x][k]; if (isFree(y) && !in[y]) { in[y] = 1; cand[nc++] = y; } }
  int n1 = nc;
  for (int i = 0; i < n1; i++) for (int k = 0; k < nnb[cand[i]]; k++) {
    int z = nbr[cand[i]][k];
    if (isFree(z) && !in[z] && nc < 24) { in[z] = 1; cand[nc++] = z; }
  }
  static int sets[2400][3], sz[2400];
  int ns = 0;
  for (int a = 0; a < nc; a++) for (int b = a + 1; b < nc; b++) for (int c = b; c <= nc; c++) {
    if (c < nc && c == b) continue;
    int t[3] = {cand[a], cand[b], c < nc ? cand[c] : -1}, k = c < nc ? 3 : 2;
    /* connected with x */
    int cells[4] = {x, t[0], t[1], t[2]}, seen = 1, grew = 1; uint8_t ok[4] = {1, 0, 0, 0};
    while (grew) { grew = 0; for (int i = 1; i <= k; i++) if (!ok[i]) for (int j = 0; j <= k; j++) if (ok[j] && adjc(cells[i], cells[j])) { ok[i] = 1; seen++; grew = 1; break; } }
    if (seen != k + 1) continue;
    int good = 1;
    for (int i = 0; i < k && good; i++) {
      int y = t[i], my = smap[y], inT = 0;
      for (int j = 0; j < k; j++) inT |= t[j] == my;
      if (!twin) good = inT;                                   /* symmetric around the mirror line */
      else good = my != y && !inT && my != x && my != smap[x]; /* stays on its own side */
    }
    /* the supports must not merge by themselves, and nothing else of value u may touch the group */
    for (int i = 0; i < k && good; i++) {
      int near = 0;
      for (int j = 0; j < k; j++) near += j != i && adjc(t[i], t[j]);
      if (near >= 2) good = 0; /* three supports in a row would merge before the move */
    }
    for (int i = 0; i <= k && good; i++) {
      int c = cells[i];
      for (int j = 0; j < nnb[c] && good; j++) {
        int z = nbr[c][j], inG = z == x;
        for (int m = 0; m < k; m++) inG |= z == t[m];
        if (!inG && role[z] != C_FREE && role[z] != C_ROCK && role[z] != C_VOID && rval[z] == u) good = 0;
        /* with a twin, its mirror tiles (also value u) must not touch this group either */
        if (twin && good) for (int m = 0; m < k; m++) if (z == smap[t[m]]) good = 0;
      }
    }
    if (!good || ns >= 2400) continue;
    memcpy(sets[ns], t, sizeof t); sz[ns] = k; ns++;
  }
  if (!ns) return 0;
  /* mostly pairs (groups of 3); a group of 4 now and then */
  /* on picture levels, sets that stay inside the picture are far likelier */
  static double wt[2400];
  double tot = 0;
  for (int i = 0; i < ns; i++) {
    wt[i] = sz[i] == 2 ? 1.0 : 0.15;
    if (maskOn) for (int j = 0; j < sz[i]; j++) if (!inMask[sets[i][j]]) wt[i] *= 0.06;
    tot += wt[i];
  }
  double r = rnd() * tot; int pick = ns - 1;
  for (int i = 0; i < ns; i++) { r -= wt[i]; if (r <= 0) { pick = i; break; } }
  memcpy(T, sets[pick], sizeof(int) * 3);
  return sz[pick];
}

/* x is reserved. Plan the merges that turn a tile placed at x into `top` through `steps` merges. */
static int buildSite(int x, int top, int steps, int twin, int depth) {
  int v0 = top - steps;
  if (v0 < 1 || v0 > S->maxStart) return -1;
  moves += twin ? 2 : 1;
  if (moves > S->parHi) return -1;
  int me = newNode(x, v0, steps);
  if (me < 0) return -1;
  for (int u = v0; u < top; u++) {
    int T[3], k = pickSupports(x, twin, u, T);
    if (!k) return -1;
    for (int i = 0; i < k; i++) reserve(T[i], C_GIVEN, u, twin);
    uint8_t handled[3] = {0};
    for (int i = 0; i < k; i++) {
      if (handled[i]) continue;
      int y = T[i];
      int pair = !twin && smap[y] != y; /* a mirror pair around a cell on the line */
      if (pair) for (int j = 0; j < k; j++) if (T[j] == smap[y]) handled[j] = 1;
      int both = twin || pair, cost = both ? 2 : 1;
      double wg = u <= S->maxStart ? 1.0 : 0;
      double ws = S->tech >= 1 && u <= S->maxStart && moves + cost <= S->parHi ? 0.3 : 0;
      double wb = u >= 2 && depth < 3 && moves + cost <= S->parHi ? 0.9 : 0;
      double r = rnd() * (wg + ws + wb);
      if (wg + ws + wb == 0) return -1;
      if (r < wg) { if (depth == 0) { finalOnly[y] = 1; if (both) finalOnly[smap[y]] = 1; } continue; }
      if (r < wg + ws) {
        reserve(y, C_SETUP, u, both);
        if (depth == 0) { finalOnly[y] = 1; if (both) finalOnly[smap[y]] = 1; }
        int a = newNode(y, u, 0); if (a < 0) return -1;
        int b = -1;
        if (pair) { b = newNode(smap[y], u, 0); if (b < 0) return -1; }
        moves += cost;
        if (moves > S->parHi) return -1;
        addKid(me, a, b);
        continue;
      }
      /* built by an earlier merge right there */
      int sub = 1;
      if (S->tech >= 2 && u - 2 >= 1 && subMax >= 2 && rnd() < 0.3) sub = 2;
      reserve(y, C_SITE, u, both);
      int a = buildSite(y, u, sub, both, depth + 1);
      if (a < 0) return -1;
      int b = pair ? mirrorTree(a) : -1;
      if (pair && b < 0) return -1;
      addKid(me, a, b);
    }
  }
  return me;
}

/* Turn the plan into a move order: what a node needs comes first; twins go one after the other or in step. */
static void emit(int n, int *out, int *len) {
  PNode *p = &pn[n];
  for (int k = 0; k < p->nk; k++) {
    if (p->twin[k] < 0) { emit(p->kid[k], out, len); continue; }
    int A[MAXQ * 2], B[MAXQ * 2], la = 0, lb = 0;
    emit(p->kid[k], A, &la); emit(p->twin[k], B, &lb);
    if (rnd() < 0.5) { for (int i = 0; i < la; i++) out[(*len)++] = A[i]; for (int i = 0; i < lb; i++) out[(*len)++] = B[i]; }
    else for (int i = 0; i < la; i++) { out[(*len)++] = A[i]; out[(*len)++] = B[i]; }
  }
  out[(*len)++] = n;
}

/* Replay the plan on the bare board to learn, for every square, which moves' merges would hit a rock there
   (first and second hit), and how many tiles of each number the plan makes (all moves, and the last move). */
static int hitA[MAXN], hitB[MAXN], made[16], finalMade[16];
static int presim(const Board *b0, int len, const int8_t *sol, const int *q, const int *wantSteps) {
  Board b = *b0;
  for (int i = 0; i < NN; i++) hitA[i] = hitB[i] = -1;
  memset(made, 0, sizeof made); memset(finalMade, 0, sizeof finalMade);
  for (int d = 0; d < len; d++) {
    int at = sol[d], g[MAXN], steps = 0;
    b.c[at] = (int8_t)q[d];
    while (b.c[at] > 0) {
      int n = group(&b, at, g);
      if (n < 3) break;
      uint8_t hit[MAXN] = {0};
      for (int k = 0; k < n; k++) for (int j = 0; j < nnb[g[k]]; j++) {
        int y = nbr[g[k]][j];
        if (hit[y]) continue;
        hit[y] = 1;
        if (hitA[y] < 0) hitA[y] = d; else if (hitB[y] < 0) hitB[y] = d;
      }
      int to = b.c[at] + 1;
      for (int k = 0; k < n; k++) b.c[g[k]] = 0;
      b.c[at] = (int8_t)to;
      if (to < 16) { made[to]++; if (d == len - 1) finalMade[to]++; }
      steps++;
    }
    if (steps != wantSteps[d]) return 0;
  }
  return 1;
}

static int okRockCell(int c) {
  int r = c / N, col = c % N, m = N - 1;
  if ((r == 0 || r == m) && (col == 0 || col == m)) return 0;
  if (!isFree(c)) return 0;
  for (int k = 0; k < nnb[c]; k++) if (role[nbr[c][k]] == C_ROCK) return 0;
  int open = 0;
  for (int k = 0; k < nnb[c]; k++) open += role[nbr[c][k]] != C_VOID;
  return open >= 2;
}
/* Place `count` rocks (in mirror pairs) where the plan's merges hit them. numbered: two-hit rocks.
   breakAt >= 0: only squares where the rock would break on that move (the last move, so the goal ends there).
   planned = 0: obstacles anywhere. Returns rocks placed. */
static int placeRocks(int count, int numbered, int breakAt, int planned) {
  int got = 0;
  for (int tries = 0; got < count && tries < 120; tries++) {
    int c = (int)(rnd() * NN);
    if (!okRockCell(c) || (smap[c] != c && (adjc(c, smap[c]) || !isFree(smap[c])))) continue;
    if (planned) {
      int when = numbered ? hitB[c] : hitA[c];
      if (when < 0) continue;
      if (breakAt >= 0 && when != breakAt) continue;
      if (smap[c] != c && (numbered ? hitB[smap[c]] : hitA[smap[c]]) < 0) continue;
    }
    reserve(c, C_ROCK, numbered ? 2 : 1, 1);
    got += smap[c] == c ? 1 : 2;
  }
  return got;
}

/* Returns the planned length (par) or 0. sol gets the planned cells. */
static int designed(const Spec *s, int sym, Board *b, int *q, int *qn, int8_t *sol, int *decoys) {
  S = s;
  /* goals: r rocks, m make, c chain, x clear to one, g glow, o order, ? any of rocks / make / chain */
  ngoals = (int)strlen(s->kinds);
  int used = 0;
  for (int k = 0; k < ngoals; k++) {
    int kind; char ch = s->kinds[k];
    if (ch == 'r') kind = 0; else if (ch == 'm') kind = 1; else if (ch == 'c') kind = 2;
    else if (ch == 'x') kind = 3; else if (ch == 'g') kind = 4; else if (ch == 'o') kind = 5;
    else { do kind = (int)(rnd() * 3); while (used >> kind & 1); }
    used |= 1 << kind;
    goals[k].kind = kind; goals[k].val = goals[k].n = 0;
  }
  int wantMake = used & 2, wantChain = used & 4, wantRocks = used & 1, wantClear = used & 8, wantGlow = used & 16, wantOrder = used & 32;
  for (int i = 0; i < NN; i++) { smap[i] = symOf(sym, i); role[i] = shapeVoid(s->shape, i) ? C_VOID : C_FREE; rval[i] = 0; finalOnly[i] = 0; glowIdx[i] = -1; }
  nglow = 0;
  npn = 0; moves = 0;
  /* the finale cell: on the mirror line (inside the picture), with room around it */
  int fc[MAXN], nf = 0;
  for (int i = 0; i < NN; i++) if (smap[i] == i && role[i] == C_FREE && (!maskOn || inMask[i])) {
    int open = 0; for (int k = 0; k < nnb[i]; k++) open += role[nbr[i][k]] == C_FREE;
    if (open >= (s->shape >= 7 ? 2 : 3)) fc[nf++] = i; /* a doorway between rooms has two open sides */
  }
  if (!nf) return 0;
  /* closer to the middle is likelier: the pattern sits in the centre of the board */
  double wsum = 0, wf[MAXN];
  for (int i = 0; i < nf; i++) { double dr = fc[i] / N - (N - 1) / 2.0, dc = fc[i] % N - (N - 1) / 2.0; wf[i] = 1.0 / (1.0 + dr * dr + dc * dc); wsum += wf[i]; }
  double pick = rnd() * wsum; int x = fc[nf - 1];
  for (int i = 0; i < nf; i++) { pick -= wf[i]; if (pick <= 0) { x = fc[i]; break; } }
  /* how the finale goes (clearing the board usually takes a chain at the end) */
  int steps;
  if (wantChain) steps = s->chain;
  else if (s->needFinale) steps = s->chain >= 3 && rnd() < 0.4 ? 3 : 2;
  else steps = rnd() < (s->tech >= 1 || wantClear ? 0.45 : 0.25) ? 2 : 1;
  subMax = wantChain ? s->chain - 1 : 2;
  int lo = 1, hi = s->maxStart;
  if (wantMake && 4 - steps > lo) lo = 4 - steps;
  if (lo > hi) return 0;
  int v0 = lo + (int)(rnd() * (hi - lo + 1));
  reserve(x, C_SITE, v0 + steps, 0);
  finalOnly[x] = 1;
  int root = buildSite(x, v0 + steps, steps, 0, 0);
  if (root < 0 || moves < s->parLo || moves > s->parHi) return 0;
  int order[MAXQ * 2], len = 0;
  emit(root, order, &len);
  if (len != moves || len > MAXQ - s->spare) return 0;
  /* some levels ask you to set things up before anything merges */
  if (s->tech >= 1 && rnd() < 0.25) {
    int o2[MAXQ * 2], l2 = 0;
    for (int i = 0; i < len; i++) if (pn[order[i]].steps == 0) o2[l2++] = order[i];
    for (int i = 0; i < len; i++) if (pn[order[i]].steps != 0) o2[l2++] = order[i];
    memcpy(order, o2, sizeof(int) * len);
  }
  for (int i = 0; i < len; i++) { q[i] = pn[order[i]].tile; sol[i] = (int8_t)pn[order[i]].at; }
  /* glowing squares: the plan's squares inside the picture (the picture must read: most of it glows) */
  if (wantGlow) {
    int cnt = 0, inside = 0;
    for (int i = 0; i < NN; i++) {
      int ro = role[i], plan = ro == C_GIVEN || ro == C_SETUP || ro == C_SITE;
      if (plan && (!maskOn || inMask[i])) { glowIdx[i] = cnt++; inside++; }
    }
    if (cnt < 4 || cnt > 30) return 0;
    if (maskOn && inside < (maskSize * 7 + 9) / 10) return 0;
    nglow = cnt;
  }
  /* replay the plan on the bare board: where would merges hit rocks, what does it make */
  Board bare;
  for (int i = 0; i < NN; i++) bare.c[i] = role[i] == C_VOID ? VOID : role[i] == C_GIVEN ? (int8_t)rval[i] : 0;
  int want[MAXQ * 2];
  for (int i = 0; i < len; i++) want[i] = pn[order[i]].steps;
  if (!presim(&bare, len, sol, q, want)) return 0;
  /* rocks: for a rock goal, where the plan's merges break them (at least one breaks on the last move);
     numbered rocks need two of the plan's merges next to them. Otherwise a few obstacles. */
  if (wantRocks) {
    int nr2 = s->rock2;
    if (nr2 > 0) { if (!placeRocks(1, 1, len - 1, 1)) return 0; nr2--; }
    else if (!placeRocks(1, 0, len - 1, 1)) return 0;
    if (nr2 > 0) placeRocks(nr2, 1, -1, 1);
    placeRocks(1 + s->rocks, 0, -1, 1);
  } else if (s->rocks) placeRocks(s->rocks, 0, -1, 0);
  /* decoys: a tempting tile (or pair) that the plan doesn't need. Never when the board must be cleared. */
  *decoys = 0;
  if (s->decoy && !wantClear && rnd() < 0.6) {
    int v = pn[order[(int)(rnd() * len)]].tile;
    for (int tries = 0; tries < 40; tries++) {
      int c = (int)(rnd() * NN);
      if (!isFree(c) || !isFree(smap[c])) continue;
      reserve(c, C_DECOY, v, 1); *decoys = smap[c] == c ? 1 : 2;
      if (rnd() < 0.5) for (int k = 0; k < nnb[c]; k++) {
        int d = nbr[c][k];
        if (isFree(d) && isFree(smap[d]) && d != smap[c] && smap[d] != c) { reserve(d, C_DECOY, v, 1); *decoys *= 2; break; }
      }
      break;
    }
  }
  /* the board, the queue (the plan's tiles in order, then the same rhythm again as spare tiles) */
  for (int i = 0; i < NN; i++) {
    int ro = role[i];
    b->c[i] = ro == C_VOID ? VOID : ro == C_ROCK ? (rval[i] == 2 ? ROCK2 : ROCK) : (ro == C_GIVEN || ro == C_DECOY) ? (int8_t)rval[i] : 0;
  }
  *qn = len + s->spare;
  for (int k = 0; k < s->spare; k++) q[len + k] = q[k % len];
  for (int k = 0; k < ngoals; k++) {
    Goal *g = &goals[k];
    if (g->kind == 1) { g->val = v0 + steps; if (g->val < 4) return 0; }
    else if (g->kind == 2) g->val = steps;
    else if (g->kind == 5) {
      /* an order the last move completes: a number the finale makes, made at least twice in the plan */
      int best = -1;
      for (int v = 15; v >= 2; v--) if (finalMade[v] && made[v] >= 2 && made[v] <= 5) { best = v; break; }
      if (best < 0) return 0;
      g->val = best; g->n = made[best];
    }
  }
  (void)wantOrder;
  /* the board shows the plan: at least as many tiles waiting as moves to make */
  int shown = 0;
  for (int i = 0; i < NN; i++) shown += role[i] == C_GIVEN;
  if (shown < len) return 0;
  /* nothing merges at the start */
  for (int i = 0; i < NN; i++) { int g[MAXN]; if (b->c[i] > 0 && group(b, i, g) >= 3) return 0; }
  /* replay the plan: every move merges exactly as planned, and the goals finish on the last move */
  Board t = *b; St done = 0;
  for (int d = 0; d < len; d++) {
    Res r = place(&t, sol[d], q[d]);
    if (r.steps != pn[order[d]].steps) return 0;
    done = advance(done, &t, &r);
    if (alldone(done) != (d == len - 1)) return 0;
  }
  return len;
}

/* ---------- long levels (Dec 15): a composed board, a fair bag of tiles, one goal, a move limit ---------- */
/*
 * Input line: F level size goal Nlo Nhi movesLo movesHi bag1 bag2 bag3 bag4 pairs maxBoard rocks rock2 shape sym mask target target3 seed
 *   goal: m make N, r smash every rock, g light every glowing square (mask = picture)
 *   bag: how many 1s, 2s, 3s, 4s each bag of tiles holds; bags are shuffled once per level (same deal every replay)
 *   pairs: mirrored pairs of equal tiles waiting on the start board (the first merges are ready)
 * Output line: F level par star2 win win3 sym goal | board | queue | solution | glow
 *   par = most moves for 3 stars, star2 = most moves for 2 stars (both read off the simulated player's wins)
 */
typedef struct {
  int level, size, N, Nlo, Nhi, movesLo, movesHi, bag[4], pairs, maxBoard, rocks, rock2, shape, sym, mask;
  char goal; double target, target3; uint32_t seed;
} FSpec;

/* A tile of value v is worth 3^(v-1) ones: making N takes 3^(N-1) of them. */
static double units(int v) { double u = 1; while (v-- > 1) u *= 3; return u; }

static int flowCandidate(const FSpec *f, int sym, Board *b, int *q, int *Lout) {
  int L = *Lout;
  for (int i = 0; i < NN; i++) { smap[i] = symOf(sym, i); role[i] = shapeVoid(f->shape, i) ? C_VOID : C_FREE; rval[i] = 0; glowIdx[i] = -1; }
  nglow = 0;
  /* pairs of equal tiles side by side, mirrored: they merge as soon as a matching tile lands next to them */
  for (int k = 0, tries = 0; k < f->pairs && tries < 200; tries++) {
    int c = (int)(rnd() * NN);
    if (!isFree(c) || !isFree(smap[c])) continue;
    int nb[4], nn = 0;
    for (int j = 0; j < nnb[c]; j++) { int d = nbr[c][j]; if (isFree(d) && isFree(smap[d]) && d != smap[c] && smap[d] != c && (smap[c] == c) == (smap[d] == d)) nb[nn++] = d; }
    if (!nn) continue;
    int d = nb[(int)(rnd() * nn)];
    double u = rnd();
    int v = 1 + (int)(u * u * f->maxBoard);
    if (v > f->maxBoard) v = f->maxBoard;
    reserve(c, C_GIVEN, v, 1); reserve(d, C_GIVEN, v, 1);
    k++;
  }
  /* rocks in the way (or to smash), mirrored */
  int want = f->rocks;
  for (int tries = 0; want > 0 && tries < 200; tries++) {
    int c = (int)(rnd() * NN);
    if (!okRockCell(c) || (smap[c] != c && (adjc(c, smap[c]) || !isFree(smap[c])))) continue;
    reserve(c, C_ROCK, want <= f->rock2 * 2 ? 2 : 1, 1);
    want -= smap[c] == c ? 1 : 2;
  }
  /* glowing squares: the picture */
  if (f->goal == 'g') {
    for (int i = 0; i < NN; i++) if (inMask[i] && role[i] != C_VOID && role[i] != C_ROCK) glowIdx[i] = nglow++;
    if (nglow < 4) return 0;
  }
  for (int i = 0; i < NN; i++) {
    int ro = role[i];
    b->c[i] = ro == C_VOID ? VOID : ro == C_ROCK ? (rval[i] == 2 ? ROCK2 : ROCK) : ro == C_GIVEN ? (int8_t)rval[i] : 0;
  }
  for (int i = 0; i < NN; i++) { int g[MAXN]; if (b->c[i] > 0 && group(b, i, g) >= 3) return 0; }
  /* the deal: fair bags (each bag holds the same tiles, shuffled), repeated to the move limit */
  int bag[64], bn = 0;
  double bagUnits = 0;
  for (int v = 0; v < 4; v++) for (int k = 0; k < f->bag[v]; k++) { bag[bn++] = v + 1; bagUnits += units(v + 1); }
  if (!bn) return 0;
  /* "Make N": enough tiles to reach N with some to spare (how much spare is part of the difficulty) */
  if (f->goal == 'm') {
    double board = 0;
    for (int i = 0; i < NN; i++) if (b->c[i] > 0) board += units(b->c[i]);
    /* a tight budget: only a little more than the goal needs, so a wasted tile matters (Dec 16) */
    double ratio = 1.1 + rnd() * 0.7, need = ratio * units(f->N) - board;
    L = need <= 0 ? f->movesLo : (int)ceil(need / (bagUnits / bn));
    if (L < f->movesLo) L = f->movesLo;
    if (L > f->movesHi) {
      /* not that much room: use every move allowed, if the tiles can still make N with a little to spare */
      L = f->movesHi;
      if (board + L * (bagUnits / bn) < 1.08 * units(f->N)) return 0;
    }
    *Lout = L;
  }
  /* The deal is composed like a song, never by looking at the player's board:
     warm-up (the numbers waiting on the board, so the first moves merge), build-up (the level's normal bag),
     rush (the bag one step up: more of the bigger tiles), finale (the normal bag). Each part is dealt from
     shuffled bags (no droughts, no floods), and no number comes three times in a row (people read streaks as unfair). */
  int warm[64], wn = 0, rush[64], rn = 0;
  for (int i = 0; i < NN; i++) if (role[i] == C_GIVEN && rval[i] <= 4 && wn < 32) warm[wn++] = rval[i];
  if (wn > 6) wn = 6;
  int lowest = bag[0]; for (int i = 1; i < bn; i++) if (bag[i] < lowest) lowest = bag[i];
  warm[wn++] = lowest;
  {
    int c[4] = {f->bag[0], f->bag[1], f->bag[2], f->bag[3]}, top = 0, most = 0;
    for (int v = 0; v < 4; v++) { if (c[v]) top = v; if (c[v] > c[most]) most = v; }
    if (top < 3 && c[most] > 1) { c[most]--; c[top + 1 <= 3 && f->bag[top] > 0 && top + 1 < 4 && top + 1 <= f->maxBoard ? top + 1 : top]++; }
    for (int v = 0; v < 4; v++) for (int k = 0; k < c[v]; k++) rush[rn++] = v + 1;
  }
  int cut1 = (L * 25 + 50) / 100, cut2 = cut1 + (L * 45 + 50) / 100, cut3 = cut2 + (L * 20 + 50) / 100;
  for (int n = 0; n < L; ) {
    int *src = n < cut1 ? warm : (n >= cut2 && n < cut3) ? rush : bag;
    int sn = n < cut1 ? wn : (n >= cut2 && n < cut3) ? rn : bn;
    int tmp[64]; memcpy(tmp, src, sizeof(int) * sn);
    for (int i = sn - 1; i > 0; i--) { int j = (int)(rnd() * (i + 1)); int t = tmp[i]; tmp[i] = tmp[j]; tmp[j] = t; }
    int end = n < cut1 ? cut1 : n < cut2 ? cut2 : n < cut3 ? cut3 : L;
    for (int i = 0; i < sn && n < end; i++) q[n++] = tmp[i];
  }
  for (int i = 2; i < L; i++) if (q[i] == q[i - 1] && q[i] == q[i - 2]) {
    for (int j = i + 1; j < L; j++) if (q[j] != q[i]) { int t = q[i]; q[i] = q[j]; q[j] = t; break; }
  }
  return 1;
}

static void flowLevel(FSpec *f) {
  setup(f->size);
  noise = 12.0; keepTogether = 1;
  rs = f->seed;
  setMask(f->goal == 'g' ? f->mask : -1);
  ngoals = 1;
  goals[0].kind = f->goal == 'r' ? 0 : f->goal == 'g' ? 4 : 1; goals[0].val = f->N; goals[0].n = 0;
  int fits[NSYM], nfit = 0;
  for (int t = 0; t < NSYM; t++) if (symFits(t, f->shape) && maskFits(t) && (t != 5 || f->sym == 5)) fits[nfit++] = t;
  if (!nfit) { printf("F %d FAIL no symmetry\n", f->level); fflush(stdout); return; }
  int prefOk = symFits(f->sym, f->shape) && maskFits(f->sym);
  double bestScore = 1e9; int found = 0;
  Board bestB; int bestQ[MAXQ], bestL = 0, bestPar = 0, bestS2 = 0, bestSym = 0; int8_t bestSol[MAXQ];
  double bestWin = 0, bestWin3 = 0; int bestGlow[MAXN], bestNglow = 0, bestN = 0;
  for (int attempt = 0; attempt < 8000 && !(found >= 30 && bestScore < 0.05) && found < 120; attempt++) {
    int sym = prefOk && rnd() < 0.75 ? f->sym : fits[(int)(rnd() * nfit)];
    f->N = f->Nlo + (int)(rnd() * (f->Nhi - f->Nlo + 1));
    goals[0].val = f->N;
    int L = f->movesLo + (int)(rnd() * (f->movesHi - f->movesLo + 1));
    if (L > MAXQ) L = MAXQ;
    Board b; int q[MAXQ];
    if (!flowCandidate(f, sym, &b, q, &L)) continue;
    int8_t sol[MAXQ];
    if (solve(&b, q, 2, 60, sol)) continue;                 /* never over in two moves */
    int par0 = solve(&b, q, L, 150, sol);                    /* winnable within the move limit */
    if (!par0) continue;
    /* the simulated player: how often it wins, and how many tiles it leaves on the board when it does */
    uint32_t keep = rs;
    int tries = 400, wins = 0, byLeft[MAXN + 1] = {0};
    for (int t = 0; t < tries; t++) { int m = playout(&b, q, L); if (m > 0) { wins++; byLeft[lastLeft]++; } }
    rs = keep;
    found++;
    double win = (double)wins / tries;
    /* tidy stars: 3 for leaving at most t3 tiles (the slot's 3-star share), 2 for at most t2 (part-way to its win rate) */
    int t3 = 0, t2 = 0, cum = 0;
    for (int k = 0; k <= NN; k++) { cum += byLeft[k]; if ((double)cum / tries >= f->target3 - 1e-9) { t3 = k; break; } }
    if (t3 < 1) t3 = 1;
    cum = 0;
    double want2 = f->target3 + 0.6 * (win - f->target3);
    for (int k = 0; k <= NN; k++) { cum += byLeft[k]; if ((double)cum / tries >= want2) { t2 = k; break; } }
    if (t2 <= t3) t2 = t3 + 1;
    int w3 = 0; for (int k = 0; k <= t3; k++) w3 += byLeft[k];
    double win3 = (double)w3 / tries;
    int s3 = t3, s2 = t2;
    double score = fabs(win - f->target) + 0.5 * fabs(win3 - f->target3) + (prefOk && sym != f->sym ? 0.03 : 0);
    if (score < bestScore) {
      bestScore = score; bestB = b; memcpy(bestQ, q, sizeof q); bestL = L; bestPar = s3; bestS2 = s2; bestSym = sym; bestN = f->N;
      memcpy(bestSol, sol, MAXQ); bestWin = win; bestWin3 = win3;
      bestNglow = nglow; for (int i = 0; i < NN; i++) if (glowIdx[i] >= 0) bestGlow[glowIdx[i]] = i;
      bestSol[0] = sol[0];
      /* keep the solver's line for hints */
      for (int k = 0; k < par0; k++) bestSol[k] = sol[k];
      bestSol[MAXQ - 1] = (int8_t)par0;
    }
  }
  if (!found) { printf("F %d FAIL\n", f->level); fflush(stdout); return; }
  int par0 = bestSol[MAXQ - 1];
  printf("F %d %d %d %.3f %.3f %d %d:%d:0 |", f->level, bestPar, bestS2, bestWin, bestWin3, bestSym, goals[0].kind, goals[0].kind == 1 ? bestN : 0);
  for (int i = 0; i < NN; i++) printf("%s%d", i ? "," : " ", bestB.c[i]);
  printf(" |");
  for (int k = 0; k < bestL; k++) printf("%s%d", k ? "," : " ", bestQ[k]);
  printf(" |");
  for (int k = 0; k < par0; k++) printf("%s%d", k ? "," : " ", bestSol[k]);
  printf(" |");
  if (!bestNglow) printf(" -");
  for (int k = 0; k < bestNglow; k++) printf("%s%d", k ? "," : " ", bestGlow[k]);
  printf("\n");
  fflush(stdout);
}

int main(void) {
  cur = malloc(sizeof(Node) * 1500 * 40);
  nxt = malloc(sizeof(Node) * 1500 * 40);
  char line[512];
  while (fgets(line, sizeof line, stdin)) {
    if (line[0] == 'F') {
      FSpec f;
      if (sscanf(line + 1, "%d %d %c %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %lf %lf %u", &f.level, &f.size, &f.goal, &f.Nlo, &f.Nhi, &f.movesLo, &f.movesHi,
                 &f.bag[0], &f.bag[1], &f.bag[2], &f.bag[3], &f.pairs, &f.maxBoard, &f.rocks, &f.rock2, &f.shape, &f.sym, &f.mask,
                 &f.target, &f.target3, &f.seed) == 21) flowLevel(&f);
      continue;
    }
    Spec s;
    noise = 22.0; keepTogether = 0;
    if (sscanf(line, "%d %d %3s %d %d %d %d %lf %d %d %d %lf %d %u %lf %d %d %d %d %d", &s.level, &s.size, s.kinds, &s.parLo, &s.parHi, &s.spare,
               &s.maxStart, &s.density, &s.rocks, &s.chain, &s.shape, &s.target, &s.needFinale, &s.seed, &s.target3,
               &s.tech, &s.decoy, &s.sym, &s.rock2, &s.mask) != 20) continue;
    setup(s.size);
    setMask(s.mask);
    rs = s.seed;
    /* if the level's shape leaves no room for a clean plan, fall back to the full board, then cut corners */
    int shapes[3] = {s.shape, 0, 1}, printed = 0;
    for (int si = 0; si < 3 && !printed; si++) {
    if ((si >= 1 && shapes[si] == shapes[0]) || (si == 2 && shapes[2] == shapes[1])) continue;
    s.shape = shapes[si];
    int fits[NSYM], nfit = 0;
    for (int t = 0; t < NSYM; t++) if (symFits(t, s.shape) && maskFits(t) && (t != 5 || s.sym == 5)) fits[nfit++] = t;
    if (!nfit) continue;
    int prefOk = symFits(s.sym, s.shape) && maskFits(s.sym);
    double good = 0.07;
    int maxAttempts = 60000;
    double bestScore = 1e9;
    Board bestB; int bestQ[MAXQ], bestQn = 0, bestPar = 0, bestFin = 0, bestSym = 0, bestDecoys = 0; int8_t bestSol[MAXQ];
    Goal bestG[MAXG]; int bestNg = 0; double bestSucc = 0, bestSucc3 = 0;
    int bestGlow[MAXN], bestNglow = 0;
    int found = 0;
    for (int attempt = 0; attempt < maxAttempts && !(found >= 40 && bestScore < good) && !(found >= 400); attempt++) {
      /* the level's own symmetry most of the time, the others now and then */
      int sym = prefOk && rnd() < 0.75 ? s.sym : fits[(int)(rnd() * nfit)];
      Board b; int q[MAXQ], qn, decoys;
      int8_t plan[MAXQ];
      int par = designed(&s, sym, &b, q, &qn, plan, &decoys);
      if (!par) continue;
      int8_t sol[MAXQ];
      /* rule 3: nothing finished in one move */
      if (solve(&b, q, 1, 50, sol)) continue;
      /* rule 1: the plan is the shortest way (a shortcut would skip part of the design) */
      if (solve(&b, q, par - 1, W, sol)) continue;
      /* rule 2: every placed tile merges */
      int fin;
      if (parked(&b, q, plan, par, &fin)) continue;
      /* rule 4: big levels end with a chain */
      if (s.needFinale && fin < 2) continue;
      /* Spare tiles (after the par line) follow one of four rules: the rhythm again from the start, the ending
         again, another shot at the finale tile, or the smallest tile. The one that gives the level its intended
         difficulty is kept: spares are what lets a player who slipped once still win with fewer stars. */
      uint32_t keep = rs;
      int bestVar = 0; double bestVarScore = 1e9;
      int lowest = q[0]; for (int k = 1; k < par; k++) if (q[k] < lowest) lowest = q[k];
      for (int var = 0; var < 4; var++) {
        for (int k = 0; k < s.spare; k++)
          q[par + k] = var == 0 ? q[k % par] : var == 1 ? q[par - s.spare + k >= 0 ? par - s.spare + k : k % par] : var == 2 ? q[par - 1] : lowest;
        int w = 0, th = 0, tr = 120;
        for (int t = 0; t < tr; t++) { int m = playout(&b, q, qn); w += m > 0; th += m > 0 && m <= par; }
        double sc = fabs((double)w / tr - s.target) + 0.8 * fabs((double)th / tr - s.target3) + (var ? 0.02 : 0);
        if (sc < bestVarScore) { bestVarScore = sc; bestVar = var; }
      }
      for (int k = 0; k < s.spare; k++)
        q[par + k] = bestVar == 0 ? q[k % par] : bestVar == 1 ? q[par - s.spare + k >= 0 ? par - s.spare + k : k % par] : bestVar == 2 ? q[par - 1] : lowest;
      int wins = 0, threes = 0, tries = 400;
      for (int t = 0; t < tries; t++) { int m = playout(&b, q, qn); wins += m > 0; threes += m > 0 && m <= par; }
      rs = keep;
      double succ = (double)wins / tries, succ3 = (double)threes / tries;
      found++;
      /* Difficulty and design count the same: on target, and as clean as possible (decoys only when they earn it). */
      double score = fabs(succ - s.target) + 0.8 * fabs(succ3 - s.target3) + (fin >= 2 ? 0 : 0.03)
                   + 0.012 * decoys + (prefOk && sym != s.sym ? 0.04 : 0);
      /* Before keeping it, make sure par really is the minimum with a much wider search. */
      if (score < bestScore) { int8_t tmp[MAXQ]; if (solve(&b, q, par - 1, 1200, tmp)) { found--; continue; } }
      if (score < bestScore) {
        bestScore = score; bestB = b; memcpy(bestQ, q, sizeof q); bestQn = qn; bestPar = par; bestFin = fin; bestSym = sym; bestDecoys = decoys;
        memcpy(bestSol, plan, MAXQ); memcpy(bestG, goals, sizeof goals); bestNg = ngoals; bestSucc = succ; bestSucc3 = succ3;
        bestNglow = nglow;
        for (int i = 0; i < NN; i++) if (glowIdx[i] >= 0) bestGlow[glowIdx[i]] = i;
      }
    }
    if (!found) continue;
    printf("%d %d %.3f %d %d %.3f %d %d", s.level, bestPar, bestSucc, bestFin, bestNg, bestSucc3, bestSym, bestDecoys);
    for (int k = 0; k < bestNg; k++) printf(" %d:%d:%d", bestG[k].kind, bestG[k].val, bestG[k].n);
    printf(" |");
    for (int i = 0; i < NN; i++) printf("%s%d", i ? "," : " ", bestB.c[i]);
    printf(" |");
    for (int k = 0; k < bestQn; k++) printf("%s%d", k ? "," : " ", bestQ[k]);
    printf(" |");
    for (int k = 0; k < bestPar; k++) printf("%s%d", k ? "," : " ", bestSol[k]);
    printf(" |");
    if (!bestNglow) printf(" -");
    for (int k = 0; k < bestNglow; k++) printf("%s%d", k ? "," : " ", bestGlow[k]);
    printf("\n");
    fflush(stdout);
    printed = 1;
    }
    if (!printed) { printf("%d FAIL\n", s.level); fflush(stdout); }
  }
  return 0;
}
