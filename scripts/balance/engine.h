/* Chain Grid engine in C, for the balance lab only (Dec 20).
 * A line-by-line port of src/engine/swipe.ts (4x4 board). check.c replays thousands of games made by the real
 * TypeScript engine and must match every score and board exactly, so results here are results for the real game. */
#ifndef CG_ENGINE_H
#define CG_ENGINE_H
#include <stdint.h>
#include <string.h>
#include <math.h>

#define N 4
#define NN 16
enum { UP, DOWN, LEFT, RIGHT };

typedef struct {
  int bag[6];          /* count of each value (index 0 = 1s) */
  int nbag;            /* number of entries used in bag */
  int start;
  int chains;
  int levelEvery;      /* 0 = no levels */
  int levelMax;
  int smash;           /* stones break next to merges: 1 = any merge, 2 = only merges in a chain, 3 = any merge but it takes two hits,
                          4 = no stones: at a level up, tiles that are too small grow to the new smallest number, 0 = nothing happens,
                          5 = Loai's rocks (Dec 26): the number is the hits left; every merge beside a rock takes one off */
  int rockCap;         /* smash 5: the most hits a new rock can need (0 = its own number) */
  int rockMerge;       /* smash 5: 1 = two equal rocks still merge */
  int rushExtra;       /* free game: one extra tile after every k-th rush swipe (0 = none) */
  int waves;           /* 0 = no waves */
  int wlen, wbuild, wrush, wbreather;
  double rushPoints;
  double buildFrom, buildTo, rushBeat, faster, fastest;
  int levelAtBreather; /* 1 = level goes up at the first breather swipe (the live rule) */
} Rules;

typedef struct {
  int8_t c[NN];        /* must stay first: canSwipeCells reads `rock` through it */
  int8_t rock;         /* tiles below this number are rocks that don't merge (0 = all tiles merge) */
  int8_t hurt[NN];     /* smash 3: a stone that was hit once */
  uint32_t rng;
  int8_t deck[64];
  int dn, di;   /* deck length, read position */
  int next;
  int64_t score;
  int moves;
  int top;
  int over;
} S;

static inline double rnd(uint32_t *st) {
  uint32_t next = *st + 0x6d2b79f5u;
  *st = next;
  uint32_t t = (next ^ (next >> 15)) * (1u | next);
  t = (t + (t ^ (t >> 7)) * (61u | t)) ^ t;
  return (double)(t ^ (t >> 14)) / 4294967296.0;
}

static inline int levelAt(const Rules *r, int swipeNo) {
  if (!r->levelEvery) return 0;
  int offset = (r->waves && r->levelAtBreather) ? r->wlen - r->wbreather - 1 : 0;
  int v = (swipeNo + offset) / r->levelEvery; /* swipeNo+offset >= 0 */
  if (swipeNo + offset < 0) v = 0;
  if (v > r->levelMax) v = r->levelMax;
  if (v < 0) v = 0;
  return v;
}
/* phase: 0 calm, 1 build, 2 rush, 3 breather */
static inline int phaseAt(const Rules *r, int swipeNo, int *wave) {
  if (!r->waves) { if (wave) *wave = 0; return 0; }
  int pos = (swipeNo - 1) % r->wlen;
  if (wave) *wave = (swipeNo - 1) / r->wlen;
  if (pos < r->wbuild) return 0;
  if (pos < r->wrush) return 1;
  if (pos < r->wbreather) return 2;
  return 3;
}
/* beat in ms, or -1 when no clock */
static inline double beatAt(const Rules *r, int swipeNo) {
  if (!r->waves) return -1;
  int wave;
  int ph = phaseAt(r, swipeNo, &wave);
  if (ph == 1) {
    int den = r->wrush - r->wbuild - 1; if (den < 1) den = 1;
    double t = (double)(((swipeNo - 1) % r->wlen) - r->wbuild) / den;
    return round(r->buildFrom + (r->buildTo - r->buildFrom) * t);
  }
  if (ph == 2) {
    double b = round(r->rushBeat * pow(r->faster, wave));
    return b < r->fastest ? r->fastest : b;
  }
  return -1;
}

static inline void deal(S *s, const Rules *r, int step) {
  if (s->di >= s->dn) {
    int k = 0;
    for (int i = 0; i < r->nbag; i++)
      for (int j = 0; j < r->bag[i]; j++) s->deck[k++] = (int8_t)(i + 1 + step);
    for (int i = k - 1; i > 0; i--) {
      double u = rnd(&s->rng);
      int j = (int)floor(u * (i + 1));
      int8_t tmp = s->deck[i]; s->deck[i] = s->deck[j]; s->deck[j] = tmp;
    }
    s->dn = k; s->di = 0;
  }
  s->next = s->deck[s->di++];
}

static void newGame(S *s, const Rules *r, uint32_t seed) {
  memset(s, 0, sizeof *s);
  s->rng = seed;
  static const int spots[6] = {N + 1, N * (N - 2) + N - 2, N - 1, N * (N - 1), 2 * N + 1, NN - 1};
  for (int k = 0; k < r->start; k++) {
    deal(s, r, 0);
    s->c[spots[k]] = (int8_t)s->next;
  }
  deal(s, r, 0);
  s->top = 0;
  for (int i = 0; i < NN; i++) if (s->c[i] > s->top) s->top = s->c[i];
}

static int LINES[4][N][N];
static int NB[NN][4], NBN[NN];
static void initTables(void) {
  for (int d = 0; d < 4; d++)
    for (int a = 0; a < N; a++)
      for (int b = 0; b < N; b++) {
        int at;
        if (d == LEFT) at = a * N + b;
        else if (d == RIGHT) at = a * N + (N - 1 - b);
        else if (d == UP) at = b * N + a;
        else at = (N - 1 - b) * N + a;
        LINES[d][a][b] = at;
      }
  for (int i = 0; i < NN; i++) {
    int r = i / N, c = i % N, k = 0;
    if (r > 0) NB[i][k++] = i - N;
    if (r < N - 1) NB[i][k++] = i + N;
    if (c > 0) NB[i][k++] = i - 1;
    if (c < N - 1) NB[i][k++] = i + 1;
    NBN[i] = k;
  }
}

static inline int canSwipeCells(const int8_t *c, int d) {
  const int rock = ((const S *)(const void *)c)->rock;
  for (int a = 0; a < N; a++) {
    int seenEmpty = 0, prev = 0;
    for (int b = 0; b < N; b++) {
      int t = c[LINES[d][a][b]];
      if (!t) { seenEmpty = 1; prev = 0; continue; }
      if (seenEmpty || (t == prev && t >= rock)) return 1;
      prev = t;
    }
  }
  return 0;
}
static inline int anyMove(const int8_t *c) {
  for (int d = 0; d < 4; d++) if (canSwipeCells(c, d)) return 1;
  return 0;
}

typedef struct { int64_t points; int merges; int chainWaves; int longest; int stonesBroken; int levelUp; } Info;

static int dropS(S *s, const Rules *r);
/* returns 0 if nothing moves; writes the new state into o (o may not alias s) */
static int swipeS(const S *s, const Rules *r, int d, S *o, Info *inf) {
  if (s->over || !canSwipeCells(s->c, d)) return 0;
  *o = *s;
  int8_t *cells = o->c;
  memset(cells, 0, NN); memset(o->hurt, 0, NN);
  int64_t points = 0;
  int fresh[NN], nf = 0, isFresh[NN] = {0};
  int nmerges = 0, hits[NN * 2], nh = 0;
  for (int a = 0; a < N; a++) {
    int w = 0, lastOk = 0, lastV = 0;
    for (int b = 0; b < N; b++) {
      int at = LINES[d][a][b];
      int t = s->c[at];
      if (!t) continue;
      if (lastOk && lastV == t && t >= s->rock) {
        int v = t + 1, into = LINES[d][a][w - 1];
        cells[into] = (int8_t)v; o->hurt[into] = 0;
        points += (int64_t)v * v * 5;
        if (!isFresh[into]) { isFresh[into] = 1; fresh[nf++] = into; }
        hits[nh++] = into; nmerges++;
        lastOk = 0;
        continue;
      }
      int to = LINES[d][a][w++];
      cells[to] = (int8_t)t; o->hurt[to] = s->hurt[at];
      lastOk = 1; lastV = t;
    }
  }
  int waves = 0, longest = 1;
  if (r->chains && nf) {
    /* sort fresh ascending */
    for (int i = 1; i < nf; i++) { int x = fresh[i], j = i - 1; while (j >= 0 && fresh[j] > x) { fresh[j + 1] = fresh[j]; j--; } fresh[j + 1] = x; }
    int active[NN], na = nf; memcpy(active, fresh, sizeof(int) * nf);
    int link = 2;
    while (na) {
      int used[NN] = {0}, nxt[NN], nn = 0, any = 0;
      for (int k = 0; k < na; k++) {
        int at = active[k];
        int t = cells[at];
        if (!t || used[at]) continue;
        int same[4], ns = 0;
        for (int q = 0; q < NBN[at]; q++) { int j = NB[at][q]; if (cells[j] && cells[j] == t && t >= s->rock && !used[j]) same[ns++] = j; }
        if (!ns) continue;
        int v = t + 1;
        for (int q = 0; q < ns; q++) { cells[same[q]] = 0; used[same[q]] = 1; }
        cells[at] = (int8_t)v; used[at] = 1;
        points += (int64_t)v * v * 5 * link;
        hits[nh++] = at;
        nxt[nn++] = at; any = 1;
      }
      if (!any) break;
      waves++; if (link > longest) longest = link;
      memcpy(active, nxt, sizeof(int) * nn); na = nn;
      link++;
    }
  }
  int swipeNo = s->moves + 1;
  int step = levelAt(r, swipeNo);
  int levelUp = step > levelAt(r, s->moves);
  int broken = 0;
  if (r->smash == 4 && levelUp) {
    for (int i = 0; i < NN; i++) if (cells[i] && cells[i] < 1 + step) { cells[i] = (int8_t)(1 + step); broken++; }
  } else if (r->smash == 5) {
    int floorV = 1 + levelAt(r, s->moves);
    for (int h = 0; h < nh; h++) for (int q = 0; q < NBN[hits[h]]; q++) {
      int j = NB[hits[h]][q], t = cells[j];
      if (t && t < floorV) { points += (int64_t)t * t * 5; cells[j] = (int8_t)(t - 1); if (t == 1) broken++; }
    }
    if (levelUp && r->rockCap) for (int i = 0; i < NN; i++) if (cells[i] > r->rockCap && cells[i] < 1 + step) cells[i] = (int8_t)r->rockCap;
  } else if (r->smash) {
    int floorV = 1 + levelAt(r, s->moves);
    for (int h = r->smash == 2 ? nmerges : 0; h < nh; h++) {
      int at = hits[h];
      for (int q = 0; q < NBN[at]; q++) {
        int j = NB[at][q];
        int t = cells[j];
        if (t && t < floorV && r->smash == 3 && !o->hurt[j]) { o->hurt[j] = 1; continue; }
        if (t && t < floorV) { points += (int64_t)t * t * 5; cells[j] = 0; broken++; }
      }
    }
  }
  /* entry: far end of each line, nearest the middle */
  static const int order[N] = {1, 2, 0, 3};
  for (int q = 0; q < N; q++) {
    int at = LINES[d][order[q]][N - 1];
    if (!cells[at]) { cells[at] = (int8_t)s->next; break; }
  }
  int nextStep = levelAt(r, swipeNo + 1);
  if (nextStep != step) { o->dn = 0; o->di = 0; }
  deal(o, r, nextStep);
  if (r->waves && phaseAt(r, swipeNo, 0) == 2) points = (int64_t)llround((double)points * r->rushPoints);
  o->rock = (int8_t)(r->smash == 5 && !r->rockMerge ? 1 + step : 0);
  int top = s->top;
  for (int i = 0; i < NN; i++) if (cells[i] > top) top = cells[i];
  o->top = top;
  o->score = s->score + points;
  o->moves = swipeNo;
  o->over = !anyMove(cells);
  if (r->rushExtra && !o->over && phaseAt(r, swipeNo, 0) == 2 && ((swipeNo - 1) % r->wlen - r->wrush + 1) % r->rushExtra == 0) dropS(o, r);
  if (inf) { inf->points = points; inf->merges = nmerges; inf->chainWaves = waves; inf->longest = longest; inf->stonesBroken = broken; inf->levelUp = levelUp; }
  return 1;
}

static inline int dropSpot(const int8_t *c) {
  static const int order[N] = {1, 2, 0, 3};
  for (int rr = 0; rr < N; rr++)
    for (int q = 0; q < N; q++) { int at = rr * N + order[q]; if (!c[at]) return at; }
  return -1;
}
/* returns 0 if the board is full (game over) */
static int dropS(S *s, const Rules *r) {
  if (s->over) return 0;
  int at = dropSpot(s->c);
  if (at < 0) return 0;
  s->c[at] = (int8_t)s->next;
  if (s->next > s->top) s->top = s->next;
  deal(s, r, levelAt(r, s->moves + 1));
  s->over = !anyMove(s->c);
  return 1;
}

/* The free game's rules from Dec 18 to 20 (the first study's baseline). */
static Rules liveRules(void) {
  Rules r;
  memset(&r, 0, sizeof r);
  r.bag[0] = 6; r.bag[1] = 4; r.bag[2] = 2; r.nbag = 3;
  r.start = 3; r.chains = 1;
  r.levelEvery = 60; r.levelMax = 5; r.smash = 1;
  r.waves = 1; r.wlen = 60; r.wbuild = 20; r.wrush = 35; r.wbreather = 55;
  r.rushPoints = 2; r.buildFrom = 2200; r.buildTo = 1300; r.rushBeat = 1000; r.faster = 0.88; r.fastest = 550;
  r.levelAtBreather = 1;
  return r;
}
/* The free game since the Dec 25 study, with the rocks of Dec 26 (src/engine/swipe.ts SWIPE_RULES). Play it with maxDrops=1. */
static Rules newRules(void) {
  Rules r = liveRules();
  r.levelEvery = 43; r.levelMax = 1000; r.smash = 5; r.rockCap = 3;
  r.wlen = 43; r.wbuild = 14; r.wrush = 22; r.wbreather = 38; r.rushExtra = 4;
  r.buildFrom = 2600; r.buildTo = 1600; r.rushBeat = 1100; r.faster = 0.9; r.fastest = 300;
  return r;
}
#endif
