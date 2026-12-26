/* What a player lives through (Dec 26): seconds per calm and per rush, and how often each kind of player does something
 * that could earn a gift (a chain of k or longer in a rush, k chain links in one rush, a chain of k once in a game).
 *   gcc -O3 -march=native -o /tmp/feel scripts/balance/feel.c -lm && /tmp/feel [games=1000] [rule=value ...] */
#define main labmain
#include "lab.c"
#undef main
int main(int argc, char **argv) {
  initTables(); initSnakes(); for (int i = 0; i < 40; i++) P3[i] = pow(3, i);
  Rules r = newRules(); MAXDROPS = 1; int G = 1000;
  for (int i = 1; i < argc; i++) { if (!strncmp(argv[i], "games=", 6)) G = atoi(argv[i] + 6); else if (!parseRule(&r, argv[i])) return 2; }
  for (int p = 0; p < 4; p++) {
    prs = 88172645463325252ull ^ ((uint64_t)(p + 1) * 0x9E3779B97F4A7C15ull);
    double ph[4] = {0}, n[4] = {0}, len[4] = {r.wbuild, r.wrush - r.wbuild, r.wbreather - r.wrush, r.wlen - r.wbreather}, rushes = 0, rc[12] = {0}, rl[40] = {0}, gc[12] = {0};
    for (int g = 0; g < G; g++) {
      Result x = play(&r, &PLAYERS[p], g * 2654435761u + 17u);
      for (int k = 0; k < 4; k++) { ph[k] += x.phs[k]; n[k] += x.phn[k]; }
      rushes += x.rushes; for (int k = 2; k < 12; k++) { rc[k] += x.rushChain[k]; gc[k] += x.longestChain >= k; } for (int k = 1; k < 40; k++) rl[k] += x.rushLinks[k];
    }
    printf("%-8s one calm %.0fs build-up %.0fs rush %.0fs breather %.0fs | rushes per game %.1f\n", PLAYERS[p].name, ph[0] / n[0] * len[0], ph[1] / n[1] * len[1], ph[2] / n[2] * len[2], ph[3] / n[3] * len[3], rushes / G);
    printf("   rush with a chain of k+:"); for (int k = 2; k < 8; k++) printf("  x%d %.0f%%", k, 100 * rc[k] / rushes);
    printf("\n   rush with k+ links:     "); for (int k = 2; k < 20; k += 2) printf("  %d %.0f%%", k, 100 * rl[k] / rushes);
    printf("\n   game with a chain of k+:"); for (int k = 3; k < 11; k++) printf("  x%d %.0f%%", k, 100 * gc[k] / G);
    printf("\n");
  }
}
