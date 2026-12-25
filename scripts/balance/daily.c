/* Does the Daily reward skill? (Dec 25) Everyone gets the same day; for each rule set we count how often one kind of
 * player beats another on the same day. 0.5 = pure luck.
 *   gcc -O3 -march=native -o /tmp/dailylab scripts/balance/daily.c -lm && /tmp/dailylab */
#define main labmain
#include "lab.c"
#undef main
#define D 50
#define R 40
/* a player who plays for points (what a leaderboard rewards): looks two swipes ahead, weighs points heavily */
static Player SCORER = {"scorer", 2, 1, 1.0, 0.6, 1.2, 3.0, 0.5, 1.2, 1000, 0.3, 0.01, 1, .4, .3};
static double SC[7][D][R], MV[7][D * R];
static int CAP;
/* extra tiles: after swipe m, one more tile drops in when the schedule says so (same for everyone, no clock) */
static int STAGE = 30, EV[5] = {0, 0, 0, 0, 0};
static int extraAt(int m) { int st = (m - 1) / STAGE; if (st > 4) st = 4; int e = EV[st]; return e > 0 && ((m - 1) % STAGE + 1) % e == 0; }
static double run(const Rules *r, uint32_t seed, int who, int L, int slot) {
  S s, o; Info inf; newGame(&s, r, seed); int k = 0;
  while (!s.over && s.moves < L) {
    int d;
    if (who < 4) d = choose(&s, r, &PLAYERS[who], 1);
    else if (who == 4) d = choose(&s, r, &SCORER, 1);
    else if (who == 5) { do d = k++ % 4; while (!canSwipeCells(s.c, d)); }
    else { do d = (int)(pr() * 4); while (!canSwipeCells(s.c, d)); }
    if (d < 0) break;
    swipeS(&s, r, d, &o, &inf); s = o;
    if (!s.over && extraAt(s.moves)) dropS(&s, r); /* a full board: nothing drops, no loss */
  }
  MV[who][slot] = s.moves;
  return (double)s.score;
}
static double beats(int a, int b) { double w = 0; for (int d = 0; d < D; d++) for (int i = 0; i < R; i++) for (int j = 0; j < R; j++) w += SC[a][d][i] > SC[b][d][j] ? 1 : SC[a][d][i] == SC[b][d][j] ? .5 : 0; return w / (D * (double)R * R); }
static double mean(int a) { double s = 0; for (int d = 0; d < D; d++) for (int i = 0; i < R; i++) s += SC[a][d][i]; return s / (D * R); }
static double pct(int w, double p) { qsort(MV[w], D * R, sizeof(double), cmpd); return MV[w][(int)(p * (D * R - 1))]; }
static void test(const char *nm, const Rules *r, int L) {
  for (int d = 0; d < D; d++) { uint32_t seed = 20270101 + d % 28 + (d / 28) * 100; for (int w = 0; w < 7; w++) for (int i = 0; i < R; i++) SC[w][d][i] = run(r, seed, w, L, d * R + i); }
  printf("%-34s avg>cas %.0f good>avg %.0f exp>good %.0f scorer>good %.0f blind>avg %.0f blind>cas %.0f | k %.1f %.1f %.1f %.1f sc%.1f bl%.1f | swipes p10/50/90", nm,
    100 * beats(1, 0), 100 * beats(2, 1), 100 * beats(3, 2), 100 * beats(4, 2), 100 * beats(5, 1), 100 * beats(5, 0), mean(0) / 1e3, mean(1) / 1e3, mean(2) / 1e3, mean(3) / 1e3, mean(4) / 1e3, mean(5) / 1e3);
  for (int w = 0; w < 4; w++) printf(" %.0f/%.0f/%.0f", pct(w, .1), pct(w, .5), pct(w, .9));
  printf("\n"); fflush(stdout);
}
#ifndef DAILY_NO_MAIN
int main(void) {
  initTables(); initSnakes(); for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  Rules p = liveRules(); p.waves = 0; p.levelEvery = 0; p.smash = 0; p.levelAtBreather = 0;
  test("live: 40 swipes", &p, 40);
  test("until stuck", &p, 100000);
  int sched[][5] = {{0, 5, 3, 2, 1}, {0, 4, 3, 2, 1}, {5, 4, 3, 2, 1}, {0, 3, 2, 1, 1}, {4, 3, 2, 1, 1}, {3, 2, 1, 1, 1}, {0, 6, 4, 3, 2}, {6, 5, 4, 3, 2}};
  int st[] = {20, 25, 30, 40}; char nm[80];
  for (int a = 0; a < 4; a++) for (int k = 0; k < 8; k++) { STAGE = st[a]; memcpy(EV, sched[k], sizeof EV); sprintf(nm, "stage %d extra 1 in %d,%d,%d,%d,%d", st[a], EV[0], EV[1], EV[2], EV[3], EV[4]); test(nm, &p, 100000); }
}
#endif
