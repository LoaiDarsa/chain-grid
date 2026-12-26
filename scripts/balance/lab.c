/* Chain Grid balance lab (Dec 20). Simulated players with a think-time model play the real rules (engine.h).
 *   lab [games=600] [speed=1] [seed=1] [csv=0] [rule=value ...]
 * Rules keys: bag=6,4,2 levelEvery levelMax smash wlen wbuild wrush wbreather rushPoints buildFrom buildTo rushBeat
 *             faster fastest waves chains
 * Players: casual, average, good, expert. Each move: think time (lognormal) against the beat -> missed beats drop
 * tiles; time pressure makes choices noisier. */
#include <stdio.h>
#include <stdlib.h>
#include "engine.h"

typedef struct {
  const char *name;
  int depth;          /* 1 = looks at this swipe only, 2 = also the next swipe */
  int expect;         /* depth 2: average over the bag's values for the unknown tile (else assume the lowest) */
  double wE, wP, wSt, wSnk, wCorner, wPts, overPen;
  double temp, eps;   /* choice noise: Gumbel temperature, chance of a careless swipe */
  double Tn, Tmin, sigma; /* seconds: natural pace, fastest, spread */
} Player;

static Player PLAYERS[5] = {
  {"casual", 1, 0, 1.0, 0.3, 0.3, 0.0, 0.5, 1.0, 30, 1.6, 0.10, 1.30, 0.55, 0.40},
  {"average", 1, 0, 1.5, 0.8, 1.0, 1.5, 2.0, 0.4, 200, 0.9, 0.04, 1.10, 0.45, 0.35},
  {"good", 2, 0, 1.2, 0.8, 1.2, 5.0, 1.0, 0.3, 400, 0.5, 0.02, 0.95, 0.38, 0.30},
  {"expert", 2, 1, 1.2, 0.8, 1.2, 7.0, 1.0, 0.3, 1000, 0.25, 0.005, 0.80, 0.30, 0.25},
  /* spammer: plays like "good" in calm, but mashes down/left as fast as possible whenever a clock runs */
  {"spammer", 2, 0, 1.2, 0.8, 1.2, 5.0, 1.0, 0.3, 400, 0.5, 0.02, 0.95, 0.38, 0.30},
};

static int TAP = 0;     /* gift: tapped as soon as this many rocks lie on the board (0 = only when it goes off by itself) */
static double HUNT = 0; /* how much a player wants long chains for the gifts (0 = doesn't aim for them) */
static double QUAL = 1.0; /* choice-noise multiplier for every player (model check) */
/* player randomness, separate from the game's dealer */
static uint64_t prs = 88172645463325252ull;
static inline double pr(void) { prs ^= prs << 13; prs ^= prs >> 7; prs ^= prs << 17; return ((prs >> 11) + 0.5) / 9007199254740992.0; }
static inline double gauss(void) { double u = pr(), v = pr(); return sqrt(-2 * log(u)) * cos(6.283185307179586 * v); }
static inline double gumbel(void) { return -log(-log(pr())); }

static double SNK[8][NN];
static void initSnakes(void) {
  double base[NN];
  int k = 0;
  for (int r = 0; r < N; r++) {
    int row = N - 1 - r;
    for (int c = 0; c < N; c++) base[row * N + (r % 2 == 0 ? c : N - 1 - c)] = NN - k++;
  }
  double w[NN]; memcpy(w, base, sizeof w);
  for (int t = 0; t < 4; t++) {
    double f[NN], rot[NN];
    for (int i = 0; i < NN; i++) f[i] = w[(i / N) * N + (N - 1 - i % N)];
    memcpy(SNK[2 * t], w, sizeof w); memcpy(SNK[2 * t + 1], f, sizeof f);
    for (int i = 0; i < NN; i++) rot[i] = w[(N - 1 - i % N) * N + i / N];
    memcpy(w, rot, sizeof w);
  }
}
static double P3[40];

static double leaf(const S *s, const Rules *r, const Player *p, double pts) {
  if (s->over) return -p->overPen;
  int floorV = 1 + levelAt(r, s->moves);
  int E = 0, Pq = 0, St = 0;
  for (int i = 0; i < NN; i++) {
    int v = s->c[i];
    if (!v) { E++; continue; }
    if (v < floorV) St++;
    if (i % N < N - 1 && s->c[i + 1] == v) Pq++;
    if (i < NN - N && s->c[i + N] == v) Pq++;
  }
  double val = p->wE * E + p->wP * Pq - p->wSt * St;
  if (p->wSnk > 0) {
    double best = 0;
    for (int k = 0; k < 8; k++) { double a = 0; for (int i = 0; i < NN; i++) if (s->c[i]) a += SNK[k][i] * P3[s->c[i]]; if (a > best) best = a; }
    val += p->wSnk * best / (P3[s->top] * NN);
  }
  if (p->wCorner > 0) {
    int ct = s->c[0] == s->top || s->c[N - 1] == s->top || s->c[NN - N] == s->top || s->c[NN - 1] == s->top;
    val += p->wCorner * ct;
  }
  double unit = 5.0 * (floorV + 1) * (floorV + 1);
  val += p->wPts * pts / unit;
  return val;
}

/* the value of swiping d from s, as this player sees it; -1e18 if the swipe does nothing */
static double moveValue(const S *s, const Rules *r, const Player *p, int d) {
  S a, b; Info ia, ib;
  if (!swipeS(s, r, d, &a, &ia)) return -1e18;
  double ptsA = ia.points;
  if (r->waves && phaseAt(r, s->moves + 1, 0) == 2) ptsA /= r->rushPoints;
  double hunt = 0;
  if (HUNT > 0) hunt = HUNT * ((a.gift > s->gift) + 3 * (a.bomb > s->bomb));
  if (p->depth == 1 || a.over) return leaf(&a, r, p, ptsA) + hunt;
  int floorV = 1 + levelAt(r, a.moves + 1);
  double total = 0, wsum = 0;
  for (int k = 0; k < (p->expect ? r->nbag : 1); k++) {
    double w = p->expect ? r->bag[k] : 1;
    if (w <= 0) continue;
    S peek = a; peek.next = floorV + k;
    double best = -1e18;
    for (int d2 = 0; d2 < 4; d2++) {
      if (!swipeS(&peek, r, d2, &b, &ib)) continue;
      double v = leaf(&b, r, p, ib.points * 0.5) + (HUNT > 0 ? 0.7 * HUNT * ((b.gift > a.gift) + 3 * (b.bomb > a.bomb)) : 0);
      if (v > best) best = v;
    }
    if (best < -1e17) best = -p->overPen;
    total += w * best; wsum += w;
  }
  return hunt + 0.3 * ptsA / (5.0 * (floorV + 1) * (floorV + 1)) * p->wPts + total / wsum;
}

static int choose(const S *s, const Rules *r, const Player *p, double pressure) {
  double eps = p->eps * pressure * QUAL, temp = p->temp * pressure * QUAL;
  int legal[4], nl = 0;
  for (int d = 0; d < 4; d++) if (canSwipeCells(s->c, d)) legal[nl++] = d;
  if (!nl) return -1;
  if (pr() < eps) return legal[(int)(pr() * nl)];
  double best = -1e300; int pick = legal[0];
  for (int k = 0; k < nl; k++) {
    double v = moveValue(s, r, p, legal[k]) + temp * gumbel();
    if (v > best) { best = v; pick = legal[k]; }
  }
  return pick;
}

typedef struct {
  int swipes, top, wave, phase, drops, rushBeats, rushDrops, buildDrops, buildBeats, level;
  double secs; int64_t score; int longestChain;
  double phs[4]; int phn[4], waves[4]; /* waves: how many of each phase were started */ /* seconds and swipes spent in each phase */
  int gifts, giftUsed, bomb, bombUsed;
  int rushes, rushChain[12], rushLinks[40]; /* rushes played to the end; how many had a chain of k or longer; k or more chain links in all */
} Result;

static double SPEED = 1.0;
static int MAXDROPS = 99; /* missed beats that can drop a tile before one swipe */
static int DBG = 0;
static void showS(const S *s) { for (int i = 0; i < NN; i++) printf("%3d%s", s->c[i], i % N == N - 1 ? "\n" : ""); printf("next %d moves %d\n", s->next, s->moves); }
static Result play(const Rules *r, const Player *p, uint32_t seed) {
  S s, o; Info inf;
  newGame(&s, r, seed);
  Result res; memset(&res, 0, sizeof res);
  double form = exp(0.10 * gauss()); /* how sharp the player is today */
  double Tn = p->Tn * SPEED * form, Tmin = p->Tmin * SPEED * form;
  int curLong = 1, curLinks = 0;
  const double head = 0.12; /* thinking already started while the last swipe animated */
  while (!s.over && s.moves < 6000) {
    int swipeNo = s.moves + 1;
    const int phNow = phaseAt(r, swipeNo, 0); const double secs0 = res.secs;
    double beat = beatAt(r, swipeNo);
    double m = Tn, pressure = 1;
    if (beat > 0) {
      double B = beat / 1000.0;
      double target = 0.8 * B;
      m = target < Tmin ? Tmin : target > Tn ? Tn : target;
      pressure = Tn / m;
    }
    int spam = p == &PLAYERS[4] && beat > 0;
    if (spam) { m = 0.2; pressure = 1; }
    double t = spam ? 0.2 : m * exp(p->sigma * gauss());
    res.secs += t;
    if (beat > 0) {
      double B = beat / 1000.0, left = t - head;
      int ph = phaseAt(r, swipeNo, 0);
      if (ph == 2) res.rushBeats++; else res.buildBeats++;
      int dn = 0;
      while (left > B && !s.over && dn < MAXDROPS) {
        dn++;
        if (!dropS(&s, r)) { s.over = 1; break; }
        res.drops++;
        if (ph == 2) res.rushDrops++; else res.buildDrops++;
        left = left - B - 0.14 + 0.15;
        res.secs += 0.15;
      }
      if (s.over) break;
    }
    if (TAP && s.gift) {
      int rocks = 0, fl = 1 + levelAt(r, s.moves); for (int i = 0; i < NN; i++) rocks += s.c[i] && s.c[i] < fl;
      if (rocks >= TAP && useGift(&s, r)) { res.secs += 0.5; if (!anyMove(s.c)) { dropS(&s, r); if (s.over) break; } }
    }
    int d;
    if (spam) { static const int pref[4] = {DOWN, LEFT, RIGHT, UP}; d = -1; for (int k = 0; k < 4; k++) if (canSwipeCells(s.c, pref[k])) { d = pref[k]; break; } }
    else d = choose(&s, r, p, pressure);
    if (DBG && s.moves >= DBG) { showS(&s); printf("-> %c\n", "UDLR"[d < 0 ? 0 : d]); }
    if (d < 0) { s.over = 1; break; }
    swipeS(&s, r, d, &o, &inf);
    s = o;
    res.secs += 0.22 + 0.12 * inf.chainWaves + (inf.levelUp ? 0.5 : 0);
    if (inf.longest > res.longestChain) res.longestChain = inf.longest;
    res.phs[phNow] += res.secs - secs0; res.phn[phNow]++; if (swipeNo == 1 || phaseAt(r, swipeNo - 1, 0) != phNow) res.waves[phNow]++;
    if (phNow == 2) {
      if (inf.longest > curLong) curLong = inf.longest;
      curLinks += inf.chainWaves;
      if (phaseAt(r, swipeNo + 1, 0) != 2) {
        res.rushes++;
        for (int k = 2; k < 12; k++) if (curLong >= k) res.rushChain[k]++;
        for (int k = 1; k < 40; k++) if (curLinks >= k) res.rushLinks[k]++;
        curLong = 1; curLinks = 0;
      }
    }
  }
  res.gifts = s.giftEarned; res.giftUsed = s.giftUsed; res.bomb = s.bombGot; res.bombUsed = s.bombUsed;
  res.swipes = s.moves; res.top = s.top; res.score = s.score;
  int wave = 0;
  res.phase = phaseAt(r, s.moves < 1 ? 1 : s.moves, &wave);
  res.wave = wave; res.level = levelAt(r, s.moves);
  return res;
}

static int cmpd(const void *a, const void *b) { double x = *(const double *)a, y = *(const double *)b; return (x > y) - (x < y); }
static double q(double *v, int n, double p) { return v[(int)fmin(n - 1, floor(p * n))]; }

static int parseRule(Rules *r, const char *kv) {
  char k[64]; const char *eq = strchr(kv, '=');
  if (!eq) return 0;
  int kl = (int)(eq - kv); if (kl > 63) kl = 63;
  memcpy(k, kv, kl); k[kl] = 0;
  const char *v = eq + 1;
  double x = atof(v);
  if (!strcmp(k, "bag")) { r->nbag = 0; const char *p = v; while (*p) { r->bag[r->nbag++] = atoi(p); while (*p && *p != ',') p++; if (*p) p++; } }
  else if (!strcmp(k, "levelEvery")) r->levelEvery = (int)x;
  else if (!strcmp(k, "levelMax")) r->levelMax = (int)x;
  else if (!strcmp(k, "smash")) r->smash = (int)x;
  else if (!strcmp(k, "waves")) r->waves = (int)x;
  else if (!strcmp(k, "chains")) r->chains = (int)x;
  else if (!strcmp(k, "wlen")) r->wlen = (int)x;
  else if (!strcmp(k, "wbuild")) r->wbuild = (int)x;
  else if (!strcmp(k, "wrush")) r->wrush = (int)x;
  else if (!strcmp(k, "wbreather")) r->wbreather = (int)x;
  else if (!strcmp(k, "rushPoints")) r->rushPoints = x;
  else if (!strcmp(k, "buildFrom")) r->buildFrom = x;
  else if (!strcmp(k, "buildTo")) r->buildTo = x;
  else if (!strcmp(k, "rushBeat")) r->rushBeat = x;
  else if (!strcmp(k, "faster")) r->faster = x;
  else if (!strcmp(k, "fastest")) r->fastest = x;
  else if (!strcmp(k, "rockCap")) r->rockCap = (int)x;
  else if (!strcmp(k, "rockMerge")) r->rockMerge = (int)x;
  else if (!strcmp(k, "rushExtra")) r->rushExtra = (int)x;
  else if (!strcmp(k, "grow")) sscanf(v, "%d,%d,%d", &r->growCalm, &r->growRush, &r->growWaves);
  else if (!strcmp(k, "giftChain")) r->giftChain = (int)x;
  else if (!strcmp(k, "giftKind")) r->giftKind = (int)x;
  else if (!strcmp(k, "bombChain")) r->bombChain = (int)x;
  else if (!strcmp(k, "bombKind")) r->bombKind = (int)x;
  else if (!strcmp(k, "len")) { /* calm,build-up,rush,breather in swipes */
    int a = 14, b = 8, c = 16, d = 5; sscanf(v, "%d,%d,%d,%d", &a, &b, &c, &d);
    r->wbuild = a; r->wrush = a + b; r->wbreather = a + b + c; r->wlen = r->levelEvery = a + b + c + d;
  }
  else if (!strcmp(k, "start")) r->start = (int)x;
  else return 0;
  return 1;
}

int main(int argc, char **argv) {
  initTables(); initSnakes();
  for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  Rules r = liveRules();
  int games = 600, csv = 0, only = -1; uint32_t seed0 = 1;
  for (int i = 1; i < argc; i++) {
    if (!strncmp(argv[i], "games=", 6)) games = atoi(argv[i] + 6);
    else if (!strncmp(argv[i], "speed=", 6)) SPEED = atof(argv[i] + 6);
    else if (!strncmp(argv[i], "seed=", 5)) seed0 = (uint32_t)atol(argv[i] + 5);
    else if (!strncmp(argv[i], "csv=", 4)) csv = atoi(argv[i] + 4);
    else if (!strncmp(argv[i], "only=", 5)) only = atoi(argv[i] + 5);
    else if (!strncmp(argv[i], "tap=", 4)) TAP = atoi(argv[i] + 4);
    else if (!strncmp(argv[i], "hunt=", 5)) HUNT = atof(argv[i] + 5);
    else if (!strncmp(argv[i], "qual=", 5)) QUAL = atof(argv[i] + 5);
    else if (!strncmp(argv[i], "maxDrops=", 9)) MAXDROPS = atoi(argv[i] + 9);
    else if (!parseRule(&r, argv[i])) { fprintf(stderr, "unknown %s\n", argv[i]); return 2; }
  }
  if (r.levelEvery && r.waves) r.levelEvery = r.wlen;
  Result *res = malloc(sizeof(Result) * games);
  double *v = malloc(sizeof(double) * games);
  if (!csv) printf("%-8s %6s %6s %6s %6s %6s | %8s %8s %8s | %4s %4s %4s | %5s %5s %5s | %5s %5s %5s %5s\n", "player", "min10", "min25", "MIN50", "min75", "min90", "score25", "SCORE50", "score75", "top25", "TOP", "top75", "rushMiss", "bldMiss", "wall", "P1.5x", "cv", "dieRB", "w1die");
  for (int pi = 0; pi < (only == 4 ? 5 : 4); pi++) {
    if (only >= 0 && pi != only) continue;
    prs = 88172645463325252ull ^ ((uint64_t)(pi + 1) * 0x9E3779B97F4A7C15ull) ^ seed0;
    for (int g = 0; g < games; g++) res[g] = play(&r, &PLAYERS[pi], seed0 * 7919u + (uint32_t)g * 2654435761u + 17u);
    double mins[4096], sc[4096], tp[4096];
    int n = games < 4096 ? games : 4096;
    long rb = 0, rd = 0, bb = 0, bd = 0; int waveDeaths[64] = {0}, dieRB = 0, w1 = 0;
    double sum = 0, sum2 = 0;
    for (int g = 0; g < n; g++) {
      mins[g] = res[g].secs / 60; sc[g] = (double)res[g].score; tp[g] = res[g].top;
      rb += res[g].rushBeats; rd += res[g].rushDrops; bb += res[g].buildBeats; bd += res[g].buildDrops;
      waveDeaths[res[g].wave < 63 ? res[g].wave : 63]++;
      if (res[g].phase == 1 || res[g].phase == 2) dieRB++;
      if (res[g].wave == 0) w1++;
      sum += mins[g]; sum2 += mins[g] * mins[g];
    }
    qsort(mins, n, sizeof(double), cmpd); qsort(sc, n, sizeof(double), cmpd); qsort(tp, n, sizeof(double), cmpd);
    int wall = 0; for (int w = 0; w < 64; w++) if (waveDeaths[w] > wall) wall = waveDeaths[w];
    double med = q(mins, n, 0.5); int over15 = 0; for (int g = 0; g < n; g++) if (mins[g] >= 1.5 * med) over15++;
    double mean = sum / n, cv = sqrt(fmax(0, sum2 / n - mean * mean)) / mean;
    if (csv) {
      double sw[4096]; int lc = 0; for (int g = 0; g < n; g++) { sw[g] = res[g].swipes; if (res[g].longestChain > lc) lc = res[g].longestChain; }
      qsort(sw, n, sizeof(double), cmpd);
      printf("%s,%.2f,%.2f,%.2f,%.2f,%.2f,%.0f,%.0f,%.0f,%.0f,%.0f,%.0f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.0f,%.0f,%.0f,%d\n", PLAYERS[pi].name, q(mins, n, .1), q(mins, n, .25), med, q(mins, n, .75), q(mins, n, .9),
             q(sc, n, .25), q(sc, n, .5), q(sc, n, .75), q(tp, n, .25), q(tp, n, .5), q(tp, n, .75), rb ? (double)rd / rb : 0, bb ? (double)bd / bb : 0, (double)wall / n, (double)over15 / n, cv, (double)dieRB / n, (double)w1 / n, q(sw, n, .1), q(sw, n, .5), q(sw, n, .9), lc);
    } else {
      printf("%-8s %6.1f %6.1f %6.1f %6.1f %6.1f | %8.0f %8.0f %8.0f | %4.0f %4.0f %4.0f | %5.0f%% %4.0f%% %4.0f%% | %4.0f%% %5.2f %4.0f%% %4.0f%%\n", PLAYERS[pi].name, q(mins, n, .1), q(mins, n, .25), med, q(mins, n, .75), q(mins, n, .9),
             q(sc, n, .25), q(sc, n, .5), q(sc, n, .75), q(tp, n, .25), q(tp, n, .5), q(tp, n, .75), rb ? 100.0 * rd / rb : 0, bb ? 100.0 * bd / bb : 0, 100.0 * wall / n, 100.0 * over15 / n, cv, 100.0 * dieRB / n, 100.0 * w1 / n);
      printf("         deaths by wave:");
      for (int w = 0; w < 16; w++) printf(" %d", waveDeaths[w]);
      printf("\n");
    }
  }
  return 0;
}
