/* Replays the reference games from gen-check.ts and compares every step with the real engine's output. */
#include <stdio.h>
#include <stdlib.h>
#include "engine.h"

static Rules ruleset(int k) {
  Rules r = newRules();
  /* 1 = the Daily: plain rules plus the extra tiles (applied below) */
  if (k == 1) { memset(&r, 0, sizeof r); r.bag[0] = 6; r.bag[1] = 4; r.bag[2] = 2; r.nbag = 3; r.start = 3; r.chains = 1; }
  if (k == 2) {
    r = liveRules(); r.smash = 5; r.rockCap = 2; r.giftChain = 2; r.giftKind = 1; r.bombChain = 3; r.bombKind = 2;
    r.bag[0] = 5; r.bag[1] = 4; r.bag[2] = 2; r.bag[3] = 1; r.nbag = 4;
    r.levelEvery = 40; r.levelMax = 3;
    r.wlen = 40; r.wbuild = 10; r.wrush = 22; r.wbreather = 36; r.rushPoints = 3;
    r.buildFrom = 1800; r.buildTo = 1100; r.rushBeat = 900; r.faster = 0.8; r.fastest = 450;
  }
  return r;
}
static int dailyExtra(int m) { static const int every[5] = {0, 5, 3, 2, 1}; int st = (m - 1) / 30; int e = every[st > 4 ? 4 : st]; return e && ((m - 1) % 30 + 1) % e == 0; }
static void cellsStr(const S *s, char *buf) {
  char *p = buf;
  for (int i = 0; i < NN; i++) p += sprintf(p, i ? ",%d" : "%d", s->c[i]);
  sprintf(p, " %d", s->next);
}
int main(void) {
  initTables();
  FILE *f = fopen("/tmp/cg-check.txt", "r");
  char line[512], want[256], got[256];
  S s, o; Rules r = liveRules(); int rules = 0;
  long games = 0, steps = 0, bad = 0;
  while (fgets(line, sizeof line, f)) {
    if (line[0] == 'G') {
      int rs; unsigned seed; char cs[128], nx[8];
      sscanf(line, "G %d %u %127s %7s", &rs, &seed, cs, nx);
      r = ruleset(rs); rules = rs;
      newGame(&s, &r, seed);
      snprintf(want, sizeof want, "%s %s", cs, nx);
      cellsStr(&s, got);
      if (strcmp(want, got)) { if (bad++ < 5) printf("start mismatch game %ld: want %s got %s\n", games, want, got); }
      games++;
      continue;
    }
    int a, mv, ov; long long sc; char cs[128], nx[8];
    sscanf(line, "%d %lld %d %d %127s %7s", &a, &sc, &mv, &ov, cs, nx);
    if (a == 4) dropS(&s, &r);
    else if (a == 5) useGift(&s, &r);
    else if (a == 6) useBomb(&s, &r);
    else { if (!swipeS(&s, &r, a, &o, 0)) { if (bad++ < 5) printf("no move game %ld\n", games); continue; } s = o; if (rules == 1 && !s.over && dailyExtra(s.moves)) dropS(&s, &r); }
    snprintf(want, sizeof want, "%s %s", cs, nx);
    cellsStr(&s, got);
    steps++;
    if (strcmp(want, got) || s.score != sc || s.moves != mv || s.over != ov) {
      if (bad++ < 5) printf("mismatch game %ld step %ld a=%d: want %s sc=%lld mv=%d ov=%d | got %s sc=%lld mv=%d ov=%d\n", games, steps, a, want, sc, mv, ov, got, (long long)s.score, s.moves, s.over);
    }
  }
  printf("games %ld, steps %ld, mismatches %ld\n", games, steps, bad);
  return bad ? 1 : 0;
}
