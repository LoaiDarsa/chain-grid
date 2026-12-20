#!/bin/sh
# Final check (Dec 20): today's rules vs the new balance, 2000 games per player type, with slower/faster players
# and with sloppier/sharper choices.
NEW="wlen=47 wbuild=12 wrush=22 wbreather=42 rushBeat=900 faster=0.9 fastest=300 levelMax=99 bag=5,4,3 maxDrops=1"
for cond in "speed=1" "speed=0.8" "speed=1.25" "qual=0.6" "qual=1.6"; do
  echo "##### $cond"; echo "-- live"; /tmp/lab games=2000 seed=99 $cond; echo "-- new"; /tmp/lab games=2000 seed=99 $cond $NEW
done
