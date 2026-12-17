/**
 * The game's one server function (Supabase Edge Function, Deno). Actions:
 *  - "me":        the signed-in player's nickname, if any
 *  - "nickname":  set or change the nickname (checked against the same rules as the game)
 *  - "submit":    a finished run; the server replays its swipes with the game's own engine and stores what it finds
 * The engine files are copied into ../_shared/engine by scripts/sync-server-engine.mjs before each deploy.
 * Deployed with --no-verify-jwt: this function checks the player's token itself (auth.getUser).
 */
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkDaily, checkFree, cleanNickname, isoWeek, openDailies } from "../_shared/engine/verify.ts";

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
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = await db.auth.getUser(token);
  const user = who?.user;
  if (!user) return json({ error: "sign in first" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad request" }, 400);
  }

  if (body.action === "me") {
    const { data } = await db.from("profiles").select("nickname").eq("id", user.id).maybeSingle();
    return json({ nickname: data?.nickname ?? null });
  }

  if (body.action === "nickname") {
    const name = cleanNickname(String(body.nickname ?? ""));
    if (!name) return json({ error: "Use 3 to 16 letters, numbers, spaces, _ or -, and keep it friendly." }, 400);
    const { error } = await db.from("profiles").upsert({ id: user.id, nickname: name, updated_at: new Date().toISOString() });
    if (error) return json({ error: "could not save" }, 500);
    return json({ nickname: name });
  }

  if (body.action === "submit") {
    const swipes = String(body.swipes ?? "");
    const now = Date.now();
    if (body.mode === "daily") {
      const day = Number(body.day);
      if (!openDailies(now).includes(day)) return json({ error: "this Daily is closed" }, 400);
      const c = checkDaily(day, swipes);
      if (!c.ok) return json({ error: `run refused: ${c.reason}` }, 400);
      const { error } = await db.from("runs").insert({
        user_id: user.id, mode: "daily", day, swipes, score: c.score, top: c.top, best_chain: c.bestChain, swipe_count: c.swipes, stars: c.stars,
      });
      // The first finished try counts; a second one (e.g. from another device) is kept out quietly.
      if (error && error.code !== "23505") return json({ error: "could not save" }, 500);
      return json({ ok: true, score: c.score, stars: c.stars, first: !error });
    }
    if (body.mode === "free") {
      const seed = Number(body.seed);
      const c = checkFree(seed, swipes);
      if (!c.ok) return json({ error: `run refused: ${c.reason}` }, 400);
      const { error } = await db.from("runs").insert({
        user_id: user.id, mode: "free", seed, week: isoWeek(now), swipes, score: c.score, top: c.top, best_chain: c.bestChain, swipe_count: c.swipes,
      });
      if (error && error.code !== "23505") return json({ error: "could not save" }, 500);
      return json({ ok: true, score: c.score, first: !error });
    }
    return json({ error: "unknown mode" }, 400);
  }

  return json({ error: "unknown action" }, 400);
});
