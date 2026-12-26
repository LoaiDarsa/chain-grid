// Copied from src/engine/accounts.ts by scripts/sync-server-engine.mjs. Do not edit here.
/** Rules for player names and passwords, shared by the game and the server. Pure. */

/** Look-alikes, as pairs "from-to": letters of other alphabets that look like Latin ones, and so on. Written as codes,
 *  because in plain text nobody could tell them apart. */
const TWIN = new Map(
  [
    "\u0430a \u0432b \u0441c \u0501d \u0435e \u04bbh \u043dh \u0456i \u0458j \u043ak \u04cfi \u043cm \u043eo \u0440p \u051bq \u0455s \u0442t \u0443y \u0475v \u051dw \u0445x", // Cyrillic
    "\u03b1a \u03b2b \u03b5e \u03b7n \u03b9i \u03bak \u03bcm \u03bdv \u03bfo \u03c1p \u03c4t \u03c5u \u03c7x \u03c9w", // Greek
    "\u0131i li 1i 0o", // Latin letters and digits: a capital i and a small L are the same picture in our font
    "\u0649\u064a \u06cc\u064a \u06a9\u0643 \u06c1\u0647 \u06be\u0647 \u0629\u0647", // Arabic letters that are often swapped
  ]
    .join(" ")
    .split(" ")
    .map((p) => [p[0], p[1]] as const),
);
/** Two names with the same key count as the same name, so nobody can pose as another player: case, spaces, _, -, accents,
 *  and look-alike letters and digits don't matter. Names are unique by this key, and signing in looks a name up by it. */
export const nameKey = (name: string) =>
  [...name.normalize("NFKD").toLowerCase().replace(/[\s_\u0640-]|[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g, "")]
    .map((c) => TWIN.get(c) ?? c)
    .join("");

/** Names: 3 to 16 letters (any alphabet), digits, spaces, _ or -; nothing invisible, no piled-up marks, not two
 *  look-alike alphabets in one name, and no words from a short blocklist or names that sound like the game's makers. */
const BLOCK = ["admin", "moderator", "chaingrid", "fuck", "shit", "bitch", "cunt", "nigg", "faggot", "rapist", "nazi", "hitler", "porn", "pussy", "whore", "slut", "kys"].map(nameKey);
const RESERVED = ["official", "support", "staff", "system", "claude"].map(nameKey);
export function cleanNickname(raw: string): string | null {
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 16) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u.test(name) || /\p{Default_Ignorable_Code_Point}|\p{M}{3}/u.test(name)) return null;
  if ([/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u].filter((s) => s.test(name)).length > 1) return null;
  const key = nameKey(name), flat = key.replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s");
  if (key.length < 2 || RESERVED.includes(key) || BLOCK.some((w) => flat.includes(w))) return null;
  return name;
}

export const MIN_PASSWORD = 8;
/** What is wrong with a password, or null. (The server also refuses passwords known from leaks.) */
export function passwordProblem(password: string, name: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > 72) return "That password is too long.";
  if (nameKey(password) === nameKey(name)) return "The password can't be your name.";
  if (/^(.)\1+$/.test(password) || /^(12345678|password|qwertyui|11111111)/i.test(password)) return "That one is too easy to guess.";
  return null;
}
