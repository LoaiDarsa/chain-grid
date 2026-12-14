/*
 * Chain Grid level builder (offline, used by `npm run levels`).
 *
 * Reads level specs (one per line) from stdin and writes the chosen puzzle
 * for each level to stdout. For every level it generates many candidates,
 * solves them, applies the design rules, measures difficulty with a simulated
 * player, and keeps the candidate closest to the level's target.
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
 * Input line:  level size kinds parLo parHi spare maxStart density rocks chain shape target needFinale seed target3
 *   target3: wanted 3-star rate of the simulated player (-1 = not targeted)
 *   kinds: string of r (smash rocks), m (make N), c (chain N), ? (any) e.g. "m", "rm", "?"
 * Output line: level par success finale ngoals star3 goals | board | queue | solution
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define MAXN 49
#define ROCK (-1)
#define VOID (-2)
#define MAXQ 16
#define MAXG 2

typedef struct { int8_t c[MAXN]; } Board;
typedef struct { int kind; int val; } Goal; /* kind: 0 rocks, 1 make, 2 chain */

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
typedef struct { int steps; int smashed; int top; } Res;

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

/* Place tile at `at` (must be empty) and resolve merges. */
static Res place(Board *b, int at, int tile) {
  Res r = {0, 0, 0};
  b->c[at] = (int8_t)tile;
  int g[MAXN];
  while (b->c[at] > 0) {
    int n = group(b, at, g);
    if (n < 3) break;
    int to = b->c[at] + 1;
    /* rocks touching any merging tile break (each once: it becomes empty) */
    for (int k = 0; k < n; k++) for (int j = 0; j < nnb[g[k]]; j++) if (b->c[nbr[g[k]][j]] == ROCK) { b->c[nbr[g[k]][j]] = 0; r.smashed++; }
    for (int k = 0; k < n; k++) b->c[g[k]] = 0;
    b->c[at] = (int8_t)to;
    r.steps++;
    if (to > r.top) r.top = to;
  }
  return r;
}

static int ngoals;
static Goal goals[MAXG];

static int met(const Goal *g, const Board *b, const Res *r) {
  if (g->kind == 0) { for (int i = 0; i < NN; i++) if (b->c[i] == ROCK) return 0; return 1; }
  if (g->kind == 1) { for (int i = 0; i < NN; i++) if (b->c[i] >= g->val) return 1; return r->top >= g->val; }
  return r->steps >= g->val;
}
static int mark(int done, const Board *b, const Res *r) {
  for (int k = 0; k < ngoals; k++) if (!(done >> k & 1) && met(&goals[k], b, r)) done |= 1 << k;
  return done;
}
static int alldone(int done) { return done == (1 << ngoals) - 1; }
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
static int heur(const Board *b, int done) {
  int h = pairs(b) * 4;
  for (int i = 0; i < NN; i++) h += b->c[i] == 0;
  for (int k = 0; k < ngoals; k++) {
    if (done >> k & 1) { h += 400; continue; }
    if (goals[k].kind == 0) {
      for (int i = 0; i < NN; i++) if (b->c[i] == ROCK) {
        h -= 60;
        for (int j = 0; j < nnb[i]; j++) h += b->c[nbr[i][j]] == 0;
      }
    } else if (goals[k].kind == 1) {
      int top = 0, cnt = 0;
      for (int i = 0; i < NN; i++) if (b->c[i] > top) top = b->c[i];
      for (int i = 0; i < NN; i++) cnt += b->c[i] == top;
      h += top * 40 + cnt * 15;
    }
  }
  return h;
}

typedef struct { Board b; int done; int h; int8_t path[MAXQ]; } Node;
static Node *cur, *nxt;
static int W = 300;
#define HS 65536
static uint64_t hset[HS];

static uint64_t hashb(const Board *b, int done) {
  uint64_t h = 1469598103934665603ull ^ (uint64_t)done;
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
        int nd = mark(cur[s].done, &b, &r);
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
static int playout(const Board *start, const int *q, int qn) {
  Board b = *start;
  int done = 0;
  for (int d = 0; d < qn; d++) {
    double best = -1e9; int bat = -1;
    for (int at = 0; at < NN; at++) {
      if (b.c[at] != 0) continue;
      Board t = b;
      Res r = place(&t, at, q[d]);
      int nd = mark(done, &t, &r);
      double s = 0;
      s += 60.0 * r.steps + 25.0 * r.smashed + 300.0 * __builtin_popcount(nd & ~done);
      int same = 0, rockn = 0, occ = 0;
      for (int k = 0; k < nnb[at]; k++) {
        int v = b.c[nbr[at][k]];
        same += v == q[d]; rockn += v == ROCK; occ += v != 0 && v != VOID;
      }
      if (!r.steps) s += 14.0 * same + 4.0 * occ;
      for (int k = 0; k < ngoals; k++) if (goals[k].kind == 0) s += 6.0 * rockn;
      if (!hasEmpty(&t) && !alldone(nd)) s -= 500;
      /* Gumbel noise: the player is good, not perfect */
      double u = rnd(); if (u < 1e-12) u = 1e-12;
      s += -log(-log(u)) * 22.0;
      if (s > best) { best = s; bat = at; }
    }
    if (bat < 0) return 0;
    Res r = place(&b, bat, q[d]);
    done = mark(done, &b, &r);
    if (alldone(done)) return d + 1;
    if (!hasEmpty(&b)) return 0;
  }
  return 0;
}

/* ---------- candidate generation ---------- */
static int shapeVoid(int shape, int i) {
  int r = i / N, c = i % N, m = N - 1;
  switch (shape) {
    case 1: return (r == 0 || r == m) && (c == 0 || c == m);                 /* cut corners */
    case 2: return N % 2 == 1 && r == m / 2 && (c == 0 || c == m);             /* side notches (odd boards) */
    case 3: return N % 2 == 1 && r == m / 2 && c == m / 2;                     /* hole in the middle */
    case 4: return N >= 6 && ((r + c < 2) || (r + (m - c) < 2) || ((m - r) + c < 2) || ((m - r) + (m - c) < 2)); /* diamond-ish */
    case 5: return N == 6 && (r == 0 || r == m) && (c == 2 || c == 3);       /* notches top and bottom */
    case 6: return (c == 0 || c == m) && (r == m / 2 || r == (m + 1) / 2) && N == 6; /* side notches */
    default: return 0;
  }
}

typedef struct {
  int level, size, parLo, parHi, spare, maxStart, rocks, chain, shape, needFinale;
  double density, target, target3; char kinds[4]; uint32_t seed;
} Spec;

static int okRock(const Board *b, int c) {
  int r = c / N, col = c % N, m = N - 1;
  if ((r == 0 || r == m) && (col == 0 || col == m)) return 0;
  if (b->c[c] != 0) return 0;
  for (int k = 0; k < nnb[c]; k++) { int y = nbr[c][k]; if (b->c[y] == ROCK) return 0; }
  int open = 0;
  for (int k = 0; k < nnb[c]; k++) open += b->c[nbr[c][k]] != VOID;
  return open >= 2;
}

static void candidate(const Spec *s, Board *b, int *q, int *qn) {
  /* goals */
  ngoals = (int)strlen(s->kinds);
  int used = 0;
  for (int k = 0; k < ngoals; k++) {
    int kind;
    char ch = s->kinds[k];
    if (ch == 'r') kind = 0; else if (ch == 'm') kind = 1; else if (ch == 'c') kind = 2;
    else { do kind = (int)(rnd() * 3); while (used >> kind & 1); }
    used |= 1 << kind;
    goals[k].kind = kind;
  }
  for (int i = 0; i < NN; i++) b->c[i] = shapeVoid(s->shape, i) ? VOID : 0;
  /* rocks, mirrored left-right for a designed look */
  int wantRocks = s->rocks + ((used & 1) ? 2 : 0);
  for (int k = 0, tries = 0; k < wantRocks && tries < 60; tries++) {
    int c = (int)(rnd() * NN);
    int mir = (c / N) * N + (N - 1 - c % N);
    if (!okRock(b, c)) continue;
    b->c[c] = ROCK; k++;
    if (k < wantRocks && mir != c && okRock(b, mir)) { b->c[mir] = ROCK; k++; }
  }
  /* tiles, never already a group of 3 */
  for (int i = 0; i < NN; i++) {
    if (b->c[i] != 0 || rnd() > s->density) continue;
    for (int t = 0; t < 4; t++) {
      b->c[i] = (int8_t)(1 + (int)(rnd() * s->maxStart));
      int g[MAXN];
      if (group(b, i, g) < 3) break;
      b->c[i] = 0;
    }
  }
  /* queue: par + spare tiles, values that tend to match the board */
  *qn = s->parHi + s->spare;
  for (int k = 0; k < *qn; k++) {
    double r = rnd();
    int lim = s->maxStart - 1 + (r > 0.7);
    if (lim < 1) lim = 1;
    q[k] = 1 + (int)(r * lim);
    if (q[k] > s->maxStart) q[k] = s->maxStart;
  }
  int top = 0;
  for (int i = 0; i < NN; i++) if (b->c[i] > top) top = b->c[i];
  for (int k = 0; k < *qn; k++) if (q[k] > top) top = q[k];
  for (int k = 0; k < ngoals; k++) {
    if (goals[k].kind == 1) goals[k].val = (top > 3 ? top : 3) + 1;
    if (goals[k].kind == 2) goals[k].val = s->chain;
    if (goals[k].kind == 0) goals[k].val = 0;
  }
}

int main(void) {
  cur = malloc(sizeof(Node) * 1500 * 40);
  nxt = malloc(sizeof(Node) * 1500 * 40);
  char line[512];
  while (fgets(line, sizeof line, stdin)) {
    Spec s;
    if (sscanf(line, "%d %d %3s %d %d %d %d %lf %d %d %d %lf %d %u %lf", &s.level, &s.size, s.kinds, &s.parLo, &s.parHi, &s.spare,
               &s.maxStart, &s.density, &s.rocks, &s.chain, &s.shape, &s.target, &s.needFinale, &s.seed, &s.target3) != 15) continue;
    /* target3 < 0: only the win rate is targeted (the original builder, kept for levels not yet tuned for stars) */
    int stars = s.target3 >= 0;
    double good = stars ? 0.07 : 0.04;
    int maxAttempts = stars ? 12000 : 4000;
    setup(s.size);
    rs = s.seed;
    double bestScore = 1e9;
    Board bestB; int bestQ[MAXQ], bestQn = 0, bestPar = 0, bestFin = 0; int8_t bestSol[MAXQ];
    Goal bestG[MAXG]; int bestNg = 0; double bestSucc = 0, bestSucc3 = 0;
    int found = 0;
    /* A star-tuned level still far off target after the normal search, or one that almost never gives 3 stars where it should,
       gets a longer one (rare shapes, e.g. two goals + chains). */
    for (int attempt = 0; (attempt < maxAttempts || (stars && (bestScore > 0.15 || (s.target3 >= 0.08 && bestSucc3 < s.target3 / 4)) && attempt < 4 * maxAttempts)) && !(found >= 12 && bestScore < good); attempt++) {
      Board b; int q[MAXQ], qn;
      candidate(&s, &b, q, &qn);
      int8_t sol[MAXQ];
      /* rule 3: nothing finished in one move */
      if (solve(&b, q, 1, 50, sol)) continue;
      /* rule 1: par inside the band (the queue keeps `spare` extra tiles for imperfect play) */
      int par = solve(&b, q, s.parHi, W, sol);
      if (!par || par < s.parLo) continue;
      if (s.parLo > 1) { int8_t tmp[MAXQ]; if (solve(&b, q, s.parLo - 1, W, tmp)) continue; }
      /* rule 2: every placed tile merges */
      int fin;
      if (parked(&b, q, sol, par, &fin)) continue;
      /* rule 4: big levels end with a chain */
      if (s.needFinale && fin < 2) continue;
      /* difficulty: simulated attempts */
      uint32_t keep = rs;
      int wins = 0, threes = 0, tries = 400;
      for (int t = 0; t < tries; t++) { int m = playout(&b, q, qn); wins += m > 0; threes += m > 0 && m <= par; }
      rs = keep;
      double succ = (double)wins / tries, succ3 = (double)threes / tries;
      found++;
      /* Stars matter as much as winning: a breather should give 3 stars often, a Hard level rarely. */
      double score = fabs(succ - s.target) + (stars ? 0.8 * fabs(succ3 - s.target3) : 0) + (fin >= 2 ? 0 : 0.03);
      /* Before keeping it, make sure par really is the minimum with a much wider search. */
      if (score < bestScore) { int8_t tmp[MAXQ]; if (solve(&b, q, par - 1, 1200, tmp)) { found--; continue; } }
      if (score < bestScore) {
        bestScore = score; bestB = b; memcpy(bestQ, q, sizeof q); bestQn = qn; bestPar = par; bestFin = fin;
        memcpy(bestSol, sol, MAXQ); memcpy(bestG, goals, sizeof goals); bestNg = ngoals; bestSucc = succ; bestSucc3 = succ3;
      }
    }
    if (!found) { printf("%d FAIL\n", s.level); fflush(stdout); continue; }
    printf("%d %d %.3f %d %d %.3f", s.level, bestPar, bestSucc, bestFin, bestNg, bestSucc3);
    for (int k = 0; k < bestNg; k++) printf(" %d:%d", bestG[k].kind, bestG[k].val);
    printf(" |");
    for (int i = 0; i < NN; i++) printf("%s%d", i ? "," : " ", bestB.c[i]);
    printf(" |");
    for (int k = 0; k < bestQn; k++) printf("%s%d", k ? "," : " ", bestQ[k]);
    printf(" |");
    for (int k = 0; k < bestPar; k++) printf("%s%d", k ? "," : " ", bestSol[k]);
    printf("\n");
    fflush(stdout);
  }
  return 0;
}
