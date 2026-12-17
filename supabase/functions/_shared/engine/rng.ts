// Copied from src/engine/rng.ts by scripts/sync-server-engine.mjs. Do not edit here.
/**
 * Seeded pseudo-random number generator (mulberry32).
 *
 * Pure and immutable: you pass the current state in and get the value plus
 * the next state back. This is what makes Daily mode identical for every
 * player and makes undo exact (we just restore the old state).
 */
export type RngState = number;

export function nextRandom(state: RngState): [value: number, next: RngState] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** A random seed for Endless mode. */
export function randomSeed(): RngState {
  return (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) | 0;
}
