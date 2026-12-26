/**
 * What the server function does, without knowing how the database is reached: index.ts connects it to Supabase, and the
 * local test server (tools/dev-server) connects it to a small database on the developer's machine, so the same code is
 * tested end to end.
 */
import { cleanNickname, nameKey, passwordProblem } from "./engine/accounts.ts";
import { checkDaily, openDailies } from "./engine/verify.ts";
import { cleanProgress, mergeProgress, type Progress } from "./engine/progress.ts";

export interface Profile {
  id: string;
  nickname: string;
  progress: unknown;
}
export interface Db {
  profile(id: string): Promise<Profile | null>;
  /** The player who holds a name, by its key, and whether that player can sign in with a password. */
  byName(key: string): Promise<{ id: string; saved: boolean } | null>;
  /** Counts one more use of `key`; false once it was used more than `max` times within `seconds`. */
  allow(key: string, max: number, seconds: number): Promise<boolean>;
  /** Is this password known from leaks at other companies? */
  leaked(password: string): Promise<boolean>;
  /** Creates or renames a profile. "taken" if another player holds the name. */
  saveName(id: string, nickname: string, key: string): Promise<"ok" | "taken">;
  saveProgress(id: string, progress: Progress): Promise<void>;
  /** Stores a Daily run; false if this player already has one for that day. */
  addDaily(run: { user_id: string; day: number; swipes: string; score: number; top: number; best_chain: number; swipe_count: number; stars: number }): Promise<boolean>;
  dailyOf(id: string, day: number): Promise<{ score: number; stars: number; top: number; best_chain: number; swipes: string } | null>;
  addStats(row: Record<string, number | string>): Promise<void>;
  /** Gives a guest a way to sign in (email + password in the sign-in system; the email is made up, nothing is sent). */
  setLogin(id: string, email: string, password: string): Promise<void>;
  removeUser(id: string): Promise<void>;
}
export interface User {
  id: string;
  /** Guests have no way to sign in again. */
  guest: boolean;
}
export interface Reply {
  status: number;
  body: Record<string, unknown>;
}
const ok = (body: Record<string, unknown> = {}): Reply => ({ status: 200, body: { ok: true, ...body } });
const no = (error: string, status = 400): Reply => ({ status, body: { error } });

/** Accounts made with a name and a password sign in with this address behind the scenes. It can never receive mail:
 *  .invalid is reserved for exactly that. */
export const loginEmail = (id: string) => `${id}@players.invalid`;

const NAME_RULES = "Use 3 to 16 letters, numbers, spaces, _ or -, and keep it friendly.";
const TAKEN = "That name is taken, or looks too much like another one. Try a different one.";
const LEAKED = "That password was found in a leak from another website. Pick a different one.";
const SLOW = "Too many tries. Wait a little and try again.";
const HOUR = 3600, DAY = 86_400;
/** The most an address or a player may ask for. Generous, because a whole campus can share one address. */
export const LIMITS = { statsPerAddress: 1000, statsPerDay: 20_000, loginsPerAddress: 300, perPlayer: 600, namesPerPlayer: 20 };

/** `from` stands for the sender's internet address (scrambled by index.ts); it is only used to count requests. */
export async function handle(db: Db, user: User | null, body: Record<string, unknown>, now: number, from = "?"): Promise<Reply> {
  const text = (k: string, max: number) => (typeof body[k] === "string" ? (body[k] as string).slice(0, max) : "");
  const int = (k: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(body[k])) || 0));

  // ---- without signing in ----
  if (body.action === "login") {
    // The address to sign in with for a name. Names are public anyway; the password is what protects the account.
    // Guests have no password: for them the answer is the same as for a name nobody has, so it tells nothing about them.
    if (!(await db.allow(`login:${from}`, LIMITS.loginsPerAddress, HOUR))) return no(SLOW, 429);
    const key = nameKey(text("nickname", 40));
    const found = key ? await db.byName(key) : null;
    return ok({ email: found?.saved ? loginEmail(found.id) : "nobody@players.invalid" });
  }
  if (body.action === "stats") {
    // Anyone can send these, so they are counted: nobody can fill the database with them.
    if (!(await db.allow(`stats:${from}`, LIMITS.statsPerAddress, HOUR)) || !(await db.allow("stats", LIMITS.statsPerDay, DAY))) return no(SLOW, 429);
    const mode = body.mode === "daily" ? "daily" : "free";
    await db.addStats({
      mode, rules: int("rules", 1000), score: int("score", 2_000_000_000), swipes: int("swipes", 100_000), top: int("top", 999),
      drops: int("drops", 100_000), seconds: int("seconds", 86_400), game_no: int("game_no", 1_000_000), days_since: int("days_since", 10_000),
    });
    return ok();
  }

  if (!user) return no("Sign in first.", 401);
  if (!(await db.allow(`player:${user.id}`, LIMITS.perPlayer, HOUR))) return no(SLOW, 429);
  if ((body.action === "nickname" || body.action === "account") && !(await db.allow(`name:${user.id}`, LIMITS.namesPerPlayer, HOUR))) return no(SLOW, 429);

  if (body.action === "me") {
    const p = await db.profile(user.id);
    return ok({ nickname: p?.nickname ?? null, guest: user.guest, progress: p ? cleanProgress(p.progress) : null });
  }

  if (body.action === "nickname") {
    const name = cleanNickname(text("nickname", 60));
    if (!name) return no(NAME_RULES);
    if ((await db.saveName(user.id, name, nameKey(name))) === "taken") return no(TAKEN, 409);
    return ok({ nickname: name });
  }

  if (body.action === "account") {
    // A guest picks a name and a password; the same player then signs in with them anywhere.
    if (!user.guest) return no("This account is already saved.", 409);
    const name = cleanNickname(text("nickname", 60));
    if (!name) return no(NAME_RULES);
    const password = text("password", 200);
    const bad = passwordProblem(password, name);
    if (bad) return no(bad);
    if (await db.leaked(password)) return no(LEAKED);
    if ((await db.saveName(user.id, name, nameKey(name))) === "taken") return no(TAKEN, 409);
    await db.setLogin(user.id, loginEmail(user.id), password);
    return ok({ nickname: name, email: loginEmail(user.id) });
  }

  if (body.action === "password") {
    // Is a new password good enough? (The sign-in system changes it, after checking the current one.)
    const password = text("password", 200);
    const bad = passwordProblem(password, (await db.profile(user.id))?.nickname ?? "");
    return bad ? no(bad) : (await db.leaked(password)) ? no(LEAKED) : ok();
  }

  if (body.action === "sync") {
    // Joins this device's progress with the saved one and sends back the result.
    const p = await db.profile(user.id);
    if (!p) return no("Pick a name first.", 409);
    const merged = mergeProgress(cleanProgress(p.progress), cleanProgress(body.progress));
    if (typeof body.set === "string") merged.set = cleanProgress({ set: body.set }).set; // the newest choice wins
    // days that haven't come yet can't have been played (and would only take up room)
    const last = Math.max(...openDailies(now));
    for (const k of Object.keys(merged.days)) if (Number(k) > last) delete merged.days[k];
    await db.saveProgress(user.id, merged);
    return ok({ progress: merged });
  }

  if (body.action === "submit") {
    const day = Number(body.day);
    if (body.mode !== "daily") return no("run refused: unknown mode");
    if (!(await db.profile(user.id))) return no("Pick a name first.", 409);
    if (!openDailies(now).includes(day)) return no("this Daily is closed");
    const swipes = typeof body.swipes === "string" ? body.swipes : "";
    const c = checkDaily(day, swipes);
    if (!c.ok) return no(`run refused: ${c.reason}`);
    const first = await db.addDaily({ user_id: user.id, day, swipes, score: c.score, top: c.top, best_chain: c.bestChain, swipe_count: c.swipes, stars: c.stars ?? 0 });
    if (first) return ok({ first, score: c.score, stars: c.stars });
    // The first try counts. Another one (say, from a second device) is not stored; the game is told which one stands.
    const kept = await db.dailyOf(user.id, day);
    return ok({ first, score: kept?.score ?? c.score, stars: kept?.stars ?? c.stars, kept });
  }

  if (body.action === "delete") {
    await db.removeUser(user.id); // the profile and every run go with it
    return ok();
  }

  return no("unknown action");
}
