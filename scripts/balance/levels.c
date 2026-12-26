/* How far do players get? (Dec 26) Level, biggest tile and minutes at the end of a free game, for each kind of player.
 *   gcc -O3 -march=native -o /tmp/levels scripts/balance/levels.c -lm && /tmp/levels [games=2000] [rule=value ...] */
#define main labmain
#include "lab.c"
#undef main
int main(int argc, char **argv) {
  initTables(); initSnakes(); for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  Rules r = newRules(); MAXDROPS = 1; int G = 2000;
  for (int i = 1; i < argc; i++) { if (!strncmp(argv[i], "games=", 6)) G = atoi(argv[i] + 6); else if (!strncmp(argv[i], "speed=", 6)) SPEED = atof(argv[i] + 6); else if (!parseRule(&r, argv[i])) return 2; }
  double *l = malloc(8 * G), *t = malloc(8 * G), *m = malloc(8 * G), *a = malloc(8 * G);
  for (int p = 0; p < 4; p++) {
    prs = 88172645463325252ull ^ ((uint64_t)(p + 1) * 0x9E3779B97F4A7C15ull);
    for (int g = 0; g < G; g++) { Result x = play(&r, &PLAYERS[p], g * 2654435761u + 17u); l[g] = x.level + 1; t[g] = x.top; m[g] = x.secs / 60; a[g] = x.score; }
    qsort(l, G, 8, cmpd); qsort(t, G, 8, cmpd); qsort(m, G, 8, cmpd); qsort(a, G, 8, cmpd);
    printf("%-8s level p10 %.0f typical %.0f good day(p90) %.0f 1in100 %.0f best %.0f | tile %.0f / %.0f / %.0f | min %.1f / %.1f / %.1f | score %.0fk / %.0fk\n", PLAYERS[p].name, q(l, G, .1), q(l, G, .5), q(l, G, .9), q(l, G, .99), l[G - 1], q(t, G, .5), q(t, G, .9), t[G - 1], q(m, G, .5), q(m, G, .9), m[G - 1], q(a, G, .5) / 1e3, q(a, G, .9) / 1e3);
    fflush(stdout);
  }
}
