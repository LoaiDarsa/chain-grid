/**
 * The game's one server function (Supabase Edge Function, Deno). What it does is in core.ts; this file connects it to
 * the database. The engine files are copied into ./engine by scripts/sync-server-engine.mjs before each deploy.
 * Deployed with verify_jwt off: this function checks the player's token itself (auth.getUser).
 */
import { createClient } from "jsr:@supabase/supabase-js@2.120.1";
import { handle, loginEmail, type Db } from "./core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? "";
  } catch {
    return "";
  }
}

const MAX_BODY = 200_000; // the biggest honest message (years of progress) is about half of this
/** Reads the message, but keeps no more than MAX_BODY of it, whatever length it claims to have. Null if it is no good.
 *  What is too much is read and thrown away: stopping halfway leaves the function hanging for minutes (seen Dec 26). */
async function readBody(req: Request): Promise<Record<string, unknown> | "too big" | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const p of req.body ?? []) {
    size += p.length;
    if (size <= MAX_BODY) parts.push(p);
  }
  if (size > MAX_BODY) return "too big";
  try {
    const body = JSON.parse(await new Blob(parts as BlobPart[]).text());
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}
async function hash(kind: "SHA-1" | "SHA-256", text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest(kind, new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  const body = await readBody(req);
  if (body === "too big") return json({ error: "too big" }, 413);
  if (!body) return json({ error: "bad request" }, 400);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  // deno-lint-ignore no-explicit-any
  const must = <T>(r: { data: T; error: any }): T => {
    if (r.error) throw r.error;
    return r.data;
  };

  const db: Db = {
    profile: async (id) => must(await sb.from("profiles").select("id, nickname, progress").eq("id", id).maybeSingle()),
    byName: async (key) => {
      const p = must(await sb.from("profiles").select("id").eq("name_key", key).maybeSingle());
      if (!p) return null;
      const { data, error } = await sb.auth.admin.getUserById(p.id);
      if (error) throw error;
      return { id: p.id, saved: data.user?.email === loginEmail(p.id) };
    },
    allow: async (key, max, seconds) => must(await sb.rpc("take_turn", { p_key: key, p_max: max, p_seconds: seconds })) === true,
    // Have I Been Pwned gets the first 5 of the 40 characters of the scrambled password and answers with every leaked one
    // that starts the same: it never learns the password. If it can't be reached, the password passes.
    leaked: async (password) => {
      try {
        const h = (await hash("SHA-1", password)).toUpperCase();
        const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(2500) });
        return r.ok && (await r.text()).split("\n").some((l) => l.startsWith(h.slice(5) + ":") && !/:0\s*$/.test(l));
      } catch {
        return false;
      }
    },
    saveName: async (id, nickname, key) => {
      const { error } = await sb.from("profiles").upsert({ id, nickname, name_key: key, updated_at: new Date().toISOString() });
      if (error?.code === "23505") return "taken";
      if (error) throw error;
      return "ok";
    },
    saveProgress: async (id, progress) => {
      must(await sb.from("profiles").update({ progress, updated_at: new Date().toISOString() }).eq("id", id));
    },
    addDaily: async (run) => {
      const { error } = await sb.from("runs").insert({ ...run, mode: "daily" });
      if (error?.code === "23505") return false;
      if (error) throw error;
      return true;
    },
    dailyOf: async (id, day) =>
      must(await sb.from("runs").select("score, stars, top, best_chain, swipes").eq("user_id", id).eq("mode", "daily").eq("day", day).maybeSingle()),
    addStats: async (row) => {
      must(await sb.from("game_stats").insert(row));
    },
    setLogin: async (id, email, password) => {
      const { error } = await sb.auth.admin.updateUserById(id, { email, password, email_confirm: true });
      if (error) throw error;
    },
    removeUser: async (id) => {
      const { error } = await sb.auth.admin.deleteUser(id);
      if (error) throw error;
    },
  };

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  // Signed-in players send their own token; a plain visitor sends the public key, which is no token at all.
  const who = token.split(".").length === 3 ? (await sb.auth.getUser(token)).data?.user : null;
  try {
    // The address is only used to count requests, scrambled with today's date and the server's own key.
    const address = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "?";
    const from = (await hash("SHA-256", `${address} ${new Date().toISOString().slice(0, 10)} ${serverKey()}`)).slice(0, 24);
    const r = await handle(db, who ? { id: who.id, guest: !who.email } : null, body, Date.now(), from);
    return json(r.body, r.status);
  } catch (e) {
    console.error("game function failed", String(body.action), e);
    return json({ error: "Something went wrong on the server. Try again in a moment." }, 500);
  }
});
