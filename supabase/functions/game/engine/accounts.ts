// Copied from src/engine/accounts.ts by scripts/sync-server-engine.mjs. Do not edit here.
/** Rules for player names and passwords, shared by the game and the server. Pure. */

/** Names: 3–16 letters (any alphabet), digits, spaces, _ or -; no words from a short blocklist. */
const BLOCK = ["admin", "moderator", "fuck", "shit", "bitch", "cunt", "nigg", "faggot", "rapist", "nazi", "hitler", "porn", "pussy", "whore", "slut", "kys"];
export function cleanNickname(raw: string): string | null {
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 16) return null;
  if (!/^[\p{L}\p{M}\p{N} _-]+$/u.test(name)) return null;
  const flat = nameKey(name).replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s");
  if (flat.length < 2 || BLOCK.some((w) => flat.includes(w))) return null;
  return name;
}
/** Two names with the same key count as the same name (case, spaces, _ and - don't matter), so nobody can pose as
 *  another player. Names are unique by this key. */
export const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[\s_-]/g, "");

export const MIN_PASSWORD = 8;
/** What is wrong with a password, or null. */
export function passwordProblem(password: string, name: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > 72) return "That password is too long.";
  if (nameKey(password) === nameKey(name)) return "The password can't be your name.";
  if (/^(.)\1+$/.test(password) || /^(12345678|password|qwertyui|11111111)/i.test(password)) return "That one is too easy to guess.";
  return null;
}
