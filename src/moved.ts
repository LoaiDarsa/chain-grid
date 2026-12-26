/**
 * Moving house. Browsers keep saves per address, so a player who comes from the game's old address would find an empty
 * game here. The page left at the old address (scripts/moved-page.mjs) sends the saves along behind the "#" of the link;
 * that part never leaves the browser. They are only taken from the old address itself, only once, and never over an
 * account that is already on this device. Must be the first thing main.ts loads: everything else reads the saves.
 */
import { cleanProgress, mergeProgress } from "./engine/progress";

export const OLD_HOME = "https://loaidarsa.github.io";
const LIMIT = 500_000;

/** Which saves to write, given what came along and what is here. */
export function unpack(sent: string, here: (key: string) => string | null): Record<string, string> {
  const out: Record<string, string> = {};
  let came: Record<string, unknown>;
  try {
    came = JSON.parse(sent);
  } catch {
    return out;
  }
  if (!came || typeof came !== "object" || sent.length > LIMIT) return out;
  if (here("cg-account")) return out; // this device already has a player
  for (const [k, v] of Object.entries(came)) if (/^cg-[a-z-]{1,20}$/.test(k) && typeof v === "string" && here(k) === null) out[k] = v;
  const mine = here("cg-progress"), theirs = came["cg-progress"];
  if (mine && typeof theirs === "string") {
    try {
      out["cg-progress"] = JSON.stringify(mergeProgress(cleanProgress(JSON.parse(theirs)), cleanProgress(JSON.parse(mine))));
    } catch {
      /* keep what is here */
    }
  }
  return out;
}

if (typeof location !== "undefined" && location.hash.startsWith("#moved=")) {
  const sent = location.hash.slice(7);
  history.replaceState(null, "", location.pathname + location.search);
  try {
    if (new URL(document.referrer).origin === OLD_HOME) for (const [k, v] of Object.entries(unpack(decodeURIComponent(sent), (key) => localStorage.getItem(key)))) localStorage.setItem(k, v);
  } catch {
    /* no saves, or a browser that keeps none: the game starts fresh */
  }
}
