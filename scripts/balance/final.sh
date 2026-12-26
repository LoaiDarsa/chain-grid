#!/bin/sh
# Final check (Dec 26): the game before the gifts and growing waves vs now, 1000 games per player type, with slower and faster
# players and with sloppier and sharper choices. Build first: gcc -O3 -march=native -o /tmp/lab scripts/balance/lab.c -lm
SAME="len=14,8,16,5 buildFrom=2600 buildTo=1600 rushBeat=1100 fastest=300 levelMax=1000 bag=6,4,2 smash=5 rockCap=3 maxDrops=1"
OLD="$SAME faster=0.9 rushExtra=4"
NEW="$SAME faster=0.88 rushExtra=5 grow=3,2,4 giftChain=4 giftKind=1 bombChain=5 bombKind=2 tap=3"
for cond in "speed=1" "speed=0.8" "speed=1.25" "qual=0.6" "qual=1.6"; do
  echo "##### $cond"; echo "-- before"; /tmp/lab games=1000 seed=99 $cond $OLD; echo "-- new"; /tmp/lab games=1000 seed=99 $cond $NEW
done
