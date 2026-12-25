/**
 * The game's one server function (Supabase Edge Function, Deno). What it does is in core.ts; this file connects it to
 * the database. The engine files are copied into ./engine by scripts/sync-server-engine.mjs before each deploy.
 * Deployed with verify_jwt off: this function checks the player's token itself (auth.getUser).
 */
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle, type Db } from "./core.ts";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  if (Number(req.headers.get("content-length") ?? 0) > 400_000) return json({ error: "too big" }, 413);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  // deno-lint-ignore no-explicit-any
  const must = <T>(r: { data: T; error: any }): T => {
    if (r.error) throw r.error;
    return r.data;
  };

  const db: Db = {
    profile: async (id) => must(await sb.from("profiles").select("id, nickname, progress").eq("id", id).maybeSingle()),
    byName: async (key) => must(await sb.from("profiles").select("id").eq("name_key", key).maybeSingle()),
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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  // Signed-in players send their own token; a plain visitor sends the public key, which is no token at all.
  const who = token.split(".").length === 3 ? (await sb.auth.getUser(token)).data?.user : null;
  try {
    const r = await handle(db, who ? { id: who.id, guest: !who.email } : null, body, Date.now());
    return json(r.body, r.status);
  } catch (e) {
    console.error("game function failed", String(body.action), e);
    return json({ error: "Something went wrong on the server. Try again in a moment." }, 500);
  }
});
