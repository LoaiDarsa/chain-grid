/**
 * Perks: when the board grows, the player picks 1 of 3 perks for the rest of
 * the run (a light take on the "choose an upgrade" loop that makes every run
 * feel different). Offers come from the goal stream, so Daily players all get
 * the same three choices; what they pick is up to them.
 */
import { nextRandom, type RngState } from "./rng";

export type PerkId = "breaker" | "shield" | "slowRocks" | "bigMerge" | "lookout" | "toolkit";

export const PERKS: Record<PerkId, { name: string; text: string }> = {
  breaker: { name: "Rock Breaker", text: "Merges also smash rocks diagonal to where the merge lands." },
  shield: { name: "Streak Shield", text: "Your streak survives one move without a merge." },
  slowRocks: { name: "Slow Rocks", text: "Rocks fall one move later than normal." },
  bigMerge: { name: "Big Merges", text: "Merging 4 or more tiles at once scores double." },
  lookout: { name: "Lookout", text: "See where rocks will land 4 moves ahead instead of 2." },
  toolkit: { name: "Toolkit", text: "Get 2 Hammers and 1 Swap right now." },
};

export const PERK_IDS = Object.keys(PERKS) as PerkId[];

/** Three different perks the player doesn't have yet (fewer if not enough are left). */
export function offerPerks(rng: RngState, owned: readonly PerkId[]): [PerkId[], RngState] {
  const pool = PERK_IDS.filter((p) => !owned.includes(p) || p === "toolkit");
  const offer: PerkId[] = [];
  while (offer.length < 3 && pool.length) {
    const [r, next] = nextRandom(rng);
    rng = next;
    offer.push(pool.splice(Math.floor(r * pool.length), 1)[0]);
  }
  return [offer, rng];
}
