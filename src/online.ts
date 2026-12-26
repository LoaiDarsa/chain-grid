/**
 * Online: accounts, progress that follows the player, and the Daily leaderboards (Supabase).
 *  - Nothing goes online until the player picks a name. Then the game signs them in as a guest.
 *  - A guest can add a password. The same name and password then open the account on any device. No email is asked for.
 *  - "Continue with Google" appears by itself once Google sign-in is switched on in Supabase.
 *  - Daily runs are sent as their swipes; the server replays them to get the real score. Runs wait here when offline.
 *  - Public: name and Daily scores. Nothing else is shown to anyone.
 * The Supabase library is loaded only when needed, so the game itself stays small and starts fast.
 */
import config from "../online.config.json";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanProgress, mergeProgress } from "./engine/progress";
import { DAILY_VERSION, dailyNumber } from "./engine/swipe-daily";
import { clearDevice, onProgress, progress, read, replaceProgress, write } from "./store";

export const onlineReady = Boolean(config.url && config.publishableKey);
const OFFLINE = "Can't connect. Check your internet and try again.";

let clientPromise: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  clientPromise ??= import("@supabase/supabase-js")
    .then(({ createClient }) => createClient(config.url, config.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "cg-auth" } }))
    .catch(() => {
      clientPromise = null; // offline: try to load it again next time
      throw new Error(OFFLINE);
    });
  return clientPromise;
}

// ---- who is playing ----
export interface Account {
  name: string;
  /** guest: only on this device. saved: can sign in anywhere. */
  kind: "guest" | "saved";
}
export function account(): Account | null {
  const a = read<Account>("cg-account");
  if (a?.name) return a;
  try {
    const old = localStorage.getItem("cg-nick"); // guests from before Dec 25
    return old ? { name: old, kind: "guest" } : null;
  } catch {
    return null;
  }
}
/** The server no longer knows this sign-in (for example, the account was deleted on another device). */
let refused = false;
const setAccount = (a: Account | null) => write("cg-account", a);

async function call(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const sb = await client();
  const { data, error } = await sb.functions.invoke("game", { body });
  if (!error) {
    refused = false;
    return data as Record<string, unknown>;
  }
  const ctx = (error as { context?: unknown }).context;
  if (ctx instanceof Response) {
    refused = ctx.status === 401;
    const said = (await ctx.json().catch(() => null)) as { error?: string } | null;
    throw new Error(said?.error ?? "Something went wrong on the server. Try again in a moment.");
  }
  throw new Error(OFFLINE);
}
async function hasSession(): Promise<boolean> {
  const { data } = await (await client()).auth.getSession();
  return Boolean(data.session);
}
/** Is a saved account still signed in on this device? (Browsers can drop it, for example when site data is cleared.) */
export const signedIn = () => (refused ? Promise.resolve(false) : hasSession().catch(() => true));
async function guestSession() {
  if (await hasSession()) return;
  const { error } = await (await client()).auth.signInAnonymously();
  if (error) throw new Error(error.status === 429 ? "Too many new players from this connection. Try again in an hour." : OFFLINE);
}

/** Picks or changes the player's name. A new player becomes a guest. */
export async function setName(name: string): Promise<string> {
  await guestSession();
  const r = await call({ action: "nickname", nickname: name });
  const now = String(r.nickname);
  setAccount({ name: now, kind: account()?.kind ?? "guest" });
  await syncNow();
  return now;
}
/** Adds a password: the guest (or a new player) becomes an account that opens anywhere. */
export async function createAccount(name: string, password: string): Promise<void> {
  await guestSession();
  const r = await call({ action: "account", nickname: name, password });
  const { error } = await (await client()).auth.signInWithPassword({ email: String(r.email), password });
  setAccount({ name: String(r.nickname), kind: "saved" });
  if (error) throw new Error("Your account is saved, but signing in failed. Try signing in again.");
  await syncNow();
}
export async function signIn(name: string, password: string): Promise<void> {
  const sb = await client();
  const { email } = await call({ action: "login", nickname: name });
  const { error } = await sb.auth.signInWithPassword({ email: String(email), password });
  if (error)
    throw new Error(
      error.status === 429 ? "Too many tries. Wait a few minutes." : error.status && error.status < 500 ? "That name and password don't match." : OFFLINE,
    );
  await openAccount();
}
/** After signing in: joins this device's progress with the account's. */
async function openAccount(): Promise<boolean> {
  const me = await call({ action: "me" });
  write("cg-sent-days", null); // the list of sent days belongs to the account that sent them
  if (!me.nickname) return false;
  setAccount({ name: String(me.nickname), kind: me.guest ? "guest" : "saved" });
  if (me.progress) replaceProgress(mergeProgress(cleanProgress(me.progress), progress));
  await syncNow();
  return true;
}
/** Signs out and leaves the device fresh. Progress is saved online first; without a connection nothing changes. */
export async function signOut(): Promise<void> {
  if (!(await syncNow())) throw new Error("Your latest progress isn't saved online yet. Connect to the internet, then sign out.");
  await (await client()).auth.signOut({ scope: "local" });
  setAccount(null);
  clearDevice();
}
/** Changing the password takes the current one, so a phone left open on a table is not enough to take an account over. */
export async function changePassword(current: string, password: string): Promise<void> {
  const sb = await client();
  const email = (await sb.auth.getSession()).data.session?.user.email;
  if (!email) throw new Error("Sign in again first.");
  await call({ action: "password", password });
  const check = await sb.auth.signInWithPassword({ email, password: current });
  if (check.error)
    throw new Error(check.error.status === 429 ? "Too many tries. Wait a few minutes." : check.error.status && check.error.status < 500 ? "That is not your current password." : OFFLINE);
  const { error } = await sb.auth.updateUser({ password, current_password: current });
  if (error) throw new Error(error.code === "same_password" ? "That is already your password." : error.status && error.status < 500 ? error.message : OFFLINE);
}
export async function deleteAccount(): Promise<void> {
  await call({ action: "delete" });
  await (await client()).auth.signOut({ scope: "local" }).catch(() => undefined);
  setAccount(null);
  clearDevice();
}

// ---- Google (shown only when it is switched on in Supabase) ----
export async function googleReady(): Promise<boolean> {
  if (!onlineReady) return false;
  const known = sessionStorage.getItem("cg-google");
  if (known) return known === "1";
  try {
    const r = await fetch(`${config.url}/auth/v1/settings`, { headers: { apikey: config.publishableKey } });
    const on = ((await r.json()) as { external?: { google?: boolean } }).external?.google === true;
    sessionStorage.setItem("cg-google", on ? "1" : "0");
    return on;
  } catch {
    return false;
  }
}
const here = () => location.origin + location.pathname;
export async function continueWithGoogle(): Promise<void> {
  const sb = await client();
  const link = (await hasSession()) && account()?.kind === "guest";
  const { error } = link
    ? await sb.auth.linkIdentity({ provider: "google", options: { redirectTo: here() } })
    : await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: here() } });
  if (error) throw new Error("Google sign-in didn't open. Try again.");
}
/** Back from Google? Finishes signing in. Returns what the game should do next. */
export async function finishGoogle(): Promise<"none" | "done" | "need-name" | "failed"> {
  const params = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
  if (!params.has("access_token") && !params.has("code") && !params.has("error")) return "none";
  const sb = await client(); // reads the answer from the address
  const problem = params.get("error_code");
  const ok = await hasSession();
  history.replaceState(null, "", here());
  if (problem === "identity_already_exists") {
    // this Google account already has a Chain Grid account: open that one
    await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: here() } });
    return "none";
  }
  if (problem || params.has("error") || !ok) return "failed";
  return (await openAccount()) ? "done" : "need-name";
}

// ---- progress sync ----
let syncTimer = 0;
let syncing: Promise<boolean> | null = null;
/** Saves progress online, joined with whatever the account already has. True if it is safely stored. */
export function syncNow(): Promise<boolean> {
  clearTimeout(syncTimer);
  if (!onlineReady || !account()) return Promise.resolve(true);
  syncing ??= (async () => {
    try {
      if (!(await hasSession())) {
        const a = account()!;
        if (a.kind === "saved") return false; // has to sign in again (the account screen says so)
        // a guest whose browser dropped the sign-in: start a new guest under the same name, if it is still free
        await guestSession();
        try {
          await call({ action: "nickname", nickname: a.name });
        } catch (e) {
          if (/taken/.test((e as Error).message)) setAccount(null);
          return false;
        }
        write("cg-sent-days", null);
      }
      const sent = JSON.stringify(progress);
      const r = await call({ action: "sync", progress, set: progress.set });
      // keep anything played while the answer was on its way
      replaceProgress(JSON.stringify(progress) === sent ? cleanProgress(r.progress) : mergeProgress(progress, cleanProgress(r.progress)));
      write("cg-synced", Date.now());
      await sendDailies();
      return true;
    } catch {
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}
export const lastSync = () => read<number>("cg-synced");
onProgress(() => {
  if (!account()) return;
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void syncNow(), 4000);
});

// ---- sending finished Dailies ----
/** Sends finished Dailies the server doesn't have yet. The server keeps the first try for each day; if that was another
 *  device's, this device takes over that result. */
async function sendDailies(): Promise<void> {
  const today = dailyNumber(new Date());
  const sent = new Set(read<number[]>("cg-sent-days") ?? []);
  for (const day of [today - 2, today - 1, today]) {
    const d = progress.days[String(day)];
    if (!d?.done || !d.s || d.v !== DAILY_VERSION || sent.has(day)) continue;
    try {
      const r = await call({ action: "submit", mode: "daily", day, swipes: d.s });
      const kept = r.kept as { score: number; stars: number; top: number; best_chain: number; swipes: string } | null | undefined;
      if (kept) {
        progress.days[String(day)] = { done: true, s: kept.swipes, score: kept.score, stars: kept.stars, top: kept.top, chain: kept.best_chain, v: DAILY_VERSION };
        replaceProgress(progress);
      }
      sent.add(day);
    } catch (e) {
      if (/refused|closed|unknown/.test((e as Error).message)) sent.add(day); // the server will never take this one
      else break; // no connection: later
    }
  }
  write("cg-sent-days", [...sent].filter((d) => d > today - 7));
}

// ---- leaderboards ----
export type Board = "daily" | "week" | "all";
/** Every board is about the Daily (Loai, Dec 17): today's score, this week's total, all-time total. */
export interface Row {
  rank: number;
  nickname: string;
  score: number;
  stars: number;
  played: number;
  is_me: boolean;
  /** 1 to 3 for last week's top three. */
  crown: number | null;
  /** How many people are on this board. */
  players: number;
}
export async function leaderboard(board: Board, day: number, limit = 50): Promise<Row[]> {
  const sb = await client();
  const { data, error } = await sb.rpc("daily_board", { board, p_day: day, p_limit: limit });
  if (error) throw new Error("Can't load the leaderboard. Check your internet and try again.");
  return (data ?? []) as Row[];
}

// ---- anonymous numbers about finished games (no name, no device, no address) ----
export async function sendStats(row: { mode: "free" | "daily"; rules: number; score: number; swipes: number; top: number; drops: number; seconds: number }) {
  const today = dailyNumber(new Date());
  const mine = read<{ first: number; games: number }>("cg-stats") ?? { first: today, games: 0 };
  mine.games++;
  write("cg-stats", mine);
  if (!onlineReady || import.meta.env.DEV) return;
  try {
    await fetch(`${config.url}/functions/v1/game`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", apikey: config.publishableKey },
      body: JSON.stringify({ action: "stats", ...row, game_no: mine.games, days_since: today - mine.first }),
    });
  } catch {
    /* only statistics: never worth bothering the player */
  }
}
