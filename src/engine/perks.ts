/**
 * Perks: when the board grows, the player picks 1 of 3 perks for the rest of
 * the run. Each perk changes HOW you play (which tools you lean on, how you
 * handle rocks), not just a number. Offers come from their own seeded stream.
 */
import { nextRandom, type RngState } from "./rng";

export type PerkId = "chainReactor" | "rockCrusher" | "secondWind" | "longBreather" | "novaCore" | "mergeMaster";

export const PERKS: Record<PerkId, { name: string; text: string }> = {
  chainReactor: { name: "Chain Reactor", text: "Chains charge your Bomb twice as fast." },
  rockCrusher: { name: "Rock Crusher", text: "Smashing rocks charges your Hammer twice as fast and scores double." },
  secondWind: { name: "Second Wind", text: "Once this game, a full board fires a free Supernova instead of ending." },
  longBreather: { name: "Long Breather", text: "After each Rush, rocks wait 4 extra moves before falling again." },
  novaCore: { name: "Nova Core", text: "Your Supernova charges 50% faster." },
  mergeMaster: { name: "Merge Master", text: "Merging 4 or more tiles at once jumps two numbers, not one." },
};

export const PERK_IDS = Object.keys(PERKS) as PerkId[];

/** Three different perks the player doesn't have yet (fewer if not enough are left). */
export function offerPerks(rng: RngState, owned: readonly PerkId[]): [PerkId[], RngState] {
  const pool = PERK_IDS.filter((p) => !owned.includes(p));
  const offer: PerkId[] = [];
  while (offer.length < 3 && pool.length) {
    const [r, next] = nextRandom(rng);
    rng = next;
    offer.push(pool.splice(Math.floor(r * pool.length), 1)[0]);
  }
  return [offer, rng];
}
