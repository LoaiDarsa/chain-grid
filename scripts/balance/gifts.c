/* Longer phases and the two gifts (Dec 26). One block per rule set (arguments between "/" are one set):
 * minutes, level and top tile of the usual game, seconds per calm and rush, how many games see a gift and the bomb, and
 * how the best blind masher does against a casual player.
 *   gcc -O3 -march=native -o /tmp/gifts scripts/balance/gifts.c -lm && /tmp/gifts games=1000 len=14,8,16,5 / len=22,8,21,5 giftChain=4 giftKind=1 */
#define main labmain
#include "lab.c"
#undef main
static int GN = 1000;
static double *A, *M, *T, *L;
static double mash(const Rules *r, const char *pat, double pace, uint32_t seed) {
  S s, o; Info inf; newGame(&s, r, seed); int n = (int)strlen(pat), k = 0;
  while (!s.over && s.moves < 6000) {
    double beat = beatAt(r, s.moves + 1); int d = -1, tries = 0;
    while (tries < 12) { char c = pat[k++ % n]; d = c == 'd' ? DOWN : c == 'l' ? LEFT : c == 'r' ? RIGHT : UP; if (canSwipeCells(s.c, d)) break; d = -1; tries++; }
    if (d < 0) for (int q = 0; q < 4; q++) if (canSwipeCells(s.c, q)) d = q;
    double t = pace * (1 + tries);
    if (beat > 0 && t - 0.12 > beat / 1000 && !dropS(&s, r)) break;
    if (s.over) break;
    if (!canSwipeCells(s.c, d)) continue;
    swipeS(&s, r, d, &o, &inf); s = o;
  }
  return (double)s.score;
}
static void block(const char *nm, const Rules *r) {
  printf("== %s\n", nm); double cas = 0;
  for (int p = 0; p < 6; p++) { /* the four players, then a casual and an average one at real players' pace (Dec 26: 0.8 s a swipe) */
    const Player *pl = &PLAYERS[p < 4 ? p : p - 4]; SPEED = p < 4 ? 1 : 0.55;
    prs = 88172645463325252ull ^ ((uint64_t)(p + 1) * 0x9E3779B97F4A7C15ull);
    double ph[4] = {0}, wn[4] = {0}, gf = 0, gu = 0, gany = 0, b = 0, w1 = 0, x2 = 0, ru = 0;
    for (int g = 0; g < GN; g++) {
      Result x = play(r, pl, g * 2654435761u + 17u); A[g] = x.score; M[g] = x.secs / 60; T[g] = x.top; L[g] = x.level + 1;
      for (int k = 0; k < 4; k++) { ph[k] += x.phs[k]; wn[k] += x.waves[k]; }
      gf += x.gifts; gu += x.giftUsed; gany += x.gifts > 0; b += x.bomb; w1 += !x.wave; ru += x.rushes;
    }
    qsort(A, GN, 8, cmpd); qsort(M, GN, 8, cmpd); qsort(T, GN, 8, cmpd); qsort(L, GN, 8, cmpd);
    double med = q(A, GN, .5); if (!p) cas = med; for (int g = 0; g < GN; g++) x2 += A[g] >= 2 * med;
    printf("  %-8s%s %4.1f min (%.1f-%.1f) | level %2.0f (%.0f-%.0f) tile %2.0f | %4.0fk x2 %2.0f%% | calm %2.0fs rush %2.0fs | gifts %.1f a game (%.1f used), %.0f%% of rushes, %2.0f%% of games; bomb %2.0f%% | w1 %.0f%%\n", pl->name, p < 4 ? "     " : " fast", q(M, GN, .5), q(M, GN, .1), q(M, GN, .9), q(L, GN, .5), q(L, GN, .1), q(L, GN, .9), q(T, GN, .5), med / 1e3, 100 * x2 / GN,
           ph[0] / wn[0], ph[2] / wn[2], gf / GN, gu / GN, 100 * gf / (ru + .001), 100 * gany / GN, 100 * b / GN, 100 * w1 / GN);
  }
  SPEED = 1; const char *P[] = {"dldr", "dl", "dldldlr", "udlr", "dlur", "ddll", "dllr"}; const double pace[] = {.18, .3}; double worst = 0;
  for (int i = 0; i < 7; i++) for (int k = 0; k < 2; k++) { for (int g = 0; g < 500; g++) A[g] = mash(r, P[i], pace[k], g * 2654435761u + 17u); qsort(A, 500, 8, cmpd); if (q(A, 500, .5) > worst) worst = q(A, 500, .5); }
  printf("  mashing / casual %.2f\n", worst / cas); fflush(stdout);
}
int main(int argc, char **argv) {
  initTables(); initSnakes(); for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  MAXDROPS = 1; Rules r = newRules(); char nm[400] = "";
  for (int i = 1; i < argc; i++) if (!strncmp(argv[i], "games=", 6)) GN = atoi(argv[i] + 6);
  int m = GN > 500 ? GN : 500; A = malloc(8 * m); M = malloc(8 * m); T = malloc(8 * m); L = malloc(8 * m);
  for (int i = 1; i <= argc; i++) {
    if (i == argc || !strcmp(argv[i], "/")) { block(nm, &r); r = newRules(); nm[0] = 0; TAP = 0; HUNT = 0; continue; }
    if (!strncmp(argv[i], "games=", 6)) continue;
    if (!strncmp(argv[i], "tap=", 4)) { TAP = atoi(argv[i] + 4); strcat(nm, argv[i]); strcat(nm, " "); continue; }
    if (!strncmp(argv[i], "hunt=", 5)) { HUNT = atof(argv[i] + 5); strcat(nm, argv[i]); strcat(nm, " "); continue; }
    if (!parseRule(&r, argv[i])) { fprintf(stderr, "unknown %s\n", argv[i]); return 2; }
    strcat(nm, argv[i]); strcat(nm, " ");
  }
}
