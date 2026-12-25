/* Does mashing without looking beat playing? (Dec 25) Blind patterns at a fixed fast pace against the four player
 * types, on the free game.   gcc -O3 -march=native -o /tmp/mash scripts/balance/mash.c -lm && /tmp/mash [rule=value ...] */
#define main labmain
#include "lab.c"
#undef main
#define G 300
#ifndef NP
#define NP 3
#endif
static double A[G];
/* pattern letters: d l r u; the next legal one is taken; blocked = skip on */
static double mash(const Rules *r, const char *pat, double pace, uint32_t seed, int *top, int *sw) {
  S s, o; Info inf; newGame(&s, r, seed); int n = (int)strlen(pat), k = 0;
  while (!s.over && s.moves < 6000) {
    double beat = beatAt(r, s.moves + 1);
    int d = -1, tries = 0;
    while (tries < 12) { char c = pat[k++ % n]; d = c == 'd' ? DOWN : c == 'l' ? LEFT : c == 'r' ? RIGHT : UP; if (canSwipeCells(s.c, d)) break; d = -1; tries++; }
    if (d < 0) for (int q = 0; q < 4; q++) if (canSwipeCells(s.c, q)) d = q;
    double t = pace * (1 + tries);
    if (beat > 0 && t - 0.12 > beat / 1000 && !dropS(&s, r)) break;
    if (s.over) break;
    if (!canSwipeCells(s.c, d)) continue; /* the dropped tile blocked it: press the next key */
    swipeS(&s, r, d, &o, &inf); s = o;
  }
  *top = s.top; *sw = s.moves; return (double)s.score;
}
/* one line per rule set: how the four kinds of players and the best masher do, and the numbers that matter */
static void line(const char *nm, const Rules *r, int np) {
  double med[4] = {0}, mn[4] = {0}, tp[4] = {0}, wide[4] = {0}, w1 = 0;
  static double m[G], t[G];
  for (int p = 0; p < np; p++) {
    prs = 88172645463325252ull ^ ((uint64_t)(p + 1) * 0x9E3779B97F4A7C15ull);
    for (int g = 0; g < G; g++) { Result x = play(r, &PLAYERS[p], g * 2654435761u + 17u); A[g] = x.score; m[g] = x.secs / 60; t[g] = x.top; if (!p && !x.wave) w1 += 1.0 / G; }
    qsort(A, G, 8, cmpd); qsort(m, G, 8, cmpd); qsort(t, G, 8, cmpd);
    med[p] = q(A, G, .5); mn[p] = q(m, G, .5); tp[p] = q(t, G, .5);
    for (int g = 0; g < G; g++) if (A[g] >= 2 * med[p]) wide[p] += 1.0 / G;
  }
  const char *P[] = {"dldr", "dl", "dldldlr", "udlr", "dlur", "ddll", "dllr"};
  const double pace[] = {.18, .25, .35};
  double worst = 0, wt = 0; const char *wp = "";
  for (int i = 0; i < 7; i++) for (int k = 0; k < 3; k++) {
    int top, sw; for (int g = 0; g < G; g++) { A[g] = mash(r, P[i], pace[k], g * 2654435761u + 17u, &top, &sw); t[g] = top; }
    qsort(A, G, 8, cmpd); qsort(t, G, 8, cmpd);
    if (q(A, G, .5) > worst) { worst = q(A, G, .5); wt = q(t, G, .5); wp = P[i]; }
  }
  printf("%-44s mash/cas %.2f mash/avg %.2f (%s top %.0f) | min", nm, worst / med[0], worst / med[1], wp, wt);
  for (int p = 0; p < np; p++) printf(" %.1f", mn[p]);
  printf(" | top"); for (int p = 0; p < np; p++) printf(" %.0f", tp[p]);
  printf(" | k"); for (int p = 0; p < np; p++) printf(" %.0f", med[p] / 1e3);
  printf(" | x2"); for (int p = 0; p < np; p++) printf(" %.0f%%", 100 * wide[p]);
  printf(" | w1 %.0f%%\n", 100 * w1); fflush(stdout);
}
int main(int argc, char **argv) {
  initTables(); initSnakes(); for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  MAXDROPS = 1;
  Rules base = newRules(); char nm[200] = "";
  int every = 0;
  for (int i = 1; i < argc; i++) { if (!parseRule(&base, argv[i])) return 2; if (!strncmp(argv[i], "levelEvery", 10)) every = 1; strcat(nm, argv[i]); strcat(nm, " "); }
  if (!every) base.levelEvery = base.wlen;
  line(nm, &base, NP);
}
