/**
 * Online: guest accounts, nicknames, Daily leaderboards (Supabase, Dec 17). The free game has no public board.
 *  - Nothing goes online until the player picks a nickname. Then the game signs them in as a guest (no email).
 *  - Finished runs are sent as their swipes; the server replays them to get the real score. Runs wait in a queue
 *    (localStorage) when offline and are sent later.
 *  - Public: nickname and scores. Nothing else is shown to anyone.
 * The Supabase library is loaded only when needed, so the game itself stays small and fast.
 */
import config from "../online.config.json";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dir } from "./engine/swipe";
import { encodeSwipes } from "./engine/verify";

export const onlineReady = Boolean(config.url && config.publishableKey);

let clientPromise: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(config.url, config.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "cg-auth" } }),
  );
  return clientPromise;
}

const NICK_KEY = "cg-nick";
const QUEUE_KEY = "cg-pending";
const SENT_KEY = "cg-sent"; // runs the server already has (so a finished Daily is sent once, not on every visit)
export const savedNickname = (): string | null => {
  try {
    return localStorage.getItem(NICK_KEY);
  } catch {
    return null;
  }
};

async function call(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const sb = await client();
  const { data, error } = await sb.functions.invoke("game", { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) msg = ((await ctx.json()) as { error?: string }).error ?? msg;
    } catch {
      /* keep the plain message */
    }
    throw new Error(msg);
  }
  return data as Record<string, unknown>;
}

/** Signs in as a guest if needed (only once a player asks to join the leaderboards). */
async function ensureSession() {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (data.session) return;
  const { error } = await sb.auth.signInAnonymously();
  if (error) throw new Error("Could not connect. Check your internet and try again.");
}

export async function setNickname(name: string): Promise<string> {
  await ensureSession();
  const r = await call({ action: "nickname", nickname: name });
  const nick = String(r.nickname);
  try {
    localStorage.setItem(NICK_KEY, nick);
  } catch {
    /* kept on the server anyway */
  }
  return nick;
}

export type Run = { mode: "daily"; day: number; swipes: string } | { mode: "free"; seed: number; swipes: string };
export const dailyRun = (day: number, dirs: readonly Dir[]): Run => ({ mode: "daily", day, swipes: encodeSwipes(dirs) });
// Seeds are stored as unsigned 32-bit numbers (the engine reads them that way too), never 0 or negative.
export const freeRun = (seed: number, dirs: readonly Dir[]): Run => ({ mode: "free", seed: seed >>> 0 || 1, swipes: encodeSwipes(dirs) });

function queue(): Run[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function saveQueue(q: Run[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-20)));
  } catch {
    /* nothing to do */
  }
}
const same = (a: Run, b: Run) => a.mode === b.mode && a.swipes === b.swipes && (a.mode === "daily" ? a.day === (b as typeof a).day : a.seed === (b as typeof a).seed);

const runKey = (r: Run) => (r.mode === "daily" ? `d${r.day}` : `f${r.seed}`);
function sentKeys(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function markSent(r: Run) {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify([...sentKeys().filter((k) => k !== runKey(r)), runKey(r)].slice(-200)));
  } catch {
    /* at worst it is sent again; the server keeps the first one */
  }
}
export const alreadySent = (r: Run) => sentKeys().includes(runKey(r));

/** Queue a finished run and try to send everything waiting. Only for players with a nickname. */
export async function submit(run: Run): Promise<void> {
  if (!onlineReady || !savedNickname() || alreadySent(run)) return;
  const q = queue();
  if (!q.some((r) => same(r, run))) saveQueue([...q, run]);
  await flush();
}

let flushing: Promise<void> | null = null;
export function flush(): Promise<void> {
  if (!onlineReady || !savedNickname()) return Promise.resolve();
  flushing ??= (async () => {
    try {
      await ensureSession();
      for (const run of queue()) {
        try {
          await call({ action: "submit", ...run });
          markSent(run);
          saveQueue(queue().filter((r) => !same(r, run)));
        } catch (e) {
          const msg = String((e as Error).message);
          // the server refused this run for good (closed Daily, broken run): drop it; else keep it for later
          if (/refused|closed|unknown/.test(msg)) {
            markSent(run);
            saveQueue(queue().filter((r) => !same(r, run)));
          }
          else break;
        }
      }
    } catch {
      /* offline: try again next time */
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

export type Board = "daily" | "week" | "all";
/** Every board is about the Daily (Loai, Dec 17): today's score, this week's total, all-time total. */
export interface Row {
  rank: number;
  nickname: string;
  score: number;
  stars: number;
  played: number;
  is_me: boolean;
}
export async function leaderboard(board: Board, day: number): Promise<Row[]> {
  const sb = await client();
  if (savedNickname()) await ensureSession().catch(() => undefined);
  const { data, error } = await sb.rpc("daily_leaderboard", { board, p_day: day, p_limit: 50 });
  if (error) throw new Error("Could not load the leaderboard. Check your internet and try again.");
  return (data ?? []) as Row[];
}
