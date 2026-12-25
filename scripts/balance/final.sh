#!/bin/sh
# Final check (Dec 25): the Dec 20 rules vs the new ones, 1000 games per player type, with slower and faster players and
# with sloppier and sharper choices. Build first: gcc -O3 -march=native -o /tmp/lab scripts/balance/lab.c -lm
OLD="wlen=47 wbuild=12 wrush=22 wbreather=42 rushBeat=900 faster=0.9 fastest=300 levelMax=1000 bag=5,4,3 maxDrops=1"
NEW="wlen=43 wbuild=14 wrush=22 wbreather=38 buildFrom=2600 buildTo=1600 rushBeat=1100 faster=0.9 fastest=300 levelMax=1000 bag=6,4,2 smash=2 rushExtra=4 maxDrops=1"
for cond in "speed=1" "speed=0.8" "speed=1.25" "qual=0.6" "qual=1.6"; do
  echo "##### $cond"; echo "-- Dec 20"; /tmp/lab games=1000 seed=99 $cond $OLD; echo "-- new"; /tmp/lab games=1000 seed=99 $cond $NEW
done
