/**
 * After a release: does the live game work? Runs in GitHub Actions (job "live") and uses only what every player's
 * browser uses: the public page, the public key, and the game's own server function. It makes one throwaway player,
 * walks through joining, saving an account, signing in again, sending a Daily and reading the board, and then deletes
 * that player. Anything that fails stops the job with a red cross.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const { url, publishableKey } = JSON.parse(readFileSync(new URL("../online.config.json", import.meta.url), "utf8"));
const page = JSON.parse(readFileSync(new URL("../site.config.json", import.meta.url), "utf8")).address;
const [day, swipes, score] = [Number(process.env.DAILY_DAY), process.env.DAILY_SWIPES, Number(process.env.DAILY_SCORE)];
const step = (name, good, detail = "") => {
  console.log(`${good ? "ok  " : "FAIL"} ${name}`, good ? "" : detail);
  if (!good) throw new Error(name);
};

// 0. the host may still be building this version
const want = process.env.GITHUB_SHA;
for (let i = 0; want && i < 60; i++) {
  const now = await fetch(new URL("version.txt", page), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  if (now.trim() === want) break;
  if (i === 59) step("this version is online", false, now);
  await new Promise((r) => setTimeout(r, 10_000));
}

// 1. the page players get
const html = await (await fetch(page, { cache: "no-store" })).text();
const script = html.match(/src="([^"]*assets\/main-[^"]+\.js)"/)?.[1];
step("the page loads and names its script", Boolean(script), html.slice(0, 200));
step("the page only allows its own code", /Content-Security-Policy[^>]*script-src &?#?\w*;?'?self/.test(html), html.slice(0, 400));
for (const f of [script, "sw.js", "privacy.html", "share.png", "manifest.webmanifest"]) {
  const r = await fetch(new URL(f, page));
  step(`${f} is there`, r.ok, r.status);
}

// 2. an account, as a player would make one
const make = () => createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
const call = async (sb, body) => {
  const { data, error } = await sb.functions.invoke("game", { body });
  if (!error) return data;
  const said = error.context instanceof Response ? await error.context.json().catch(() => ({})) : {};
  return { failed: true, status: error.context?.status, error: said.error ?? error.message };
};
const name = `check ${randomBytes(4).toString("hex")}`;
const secret = randomBytes(12).toString("hex"), second = randomBytes(12).toString("hex");
const phone = make(), laptop = make(), stranger = make();
const joined = await phone.auth.signInAnonymously();
step("a guest can start", !joined.error, joined.error?.message);
let owner = phone;
try {
  const named = await call(phone, { action: "nickname", nickname: name });
  step("the name is saved", named.nickname === name, JSON.stringify(named));
  const twin = make();
  await twin.auth.signInAnonymously();
  const copy = await call(twin, { action: "nickname", nickname: `${name.replace(/a/g, "\u00e1")}\ufe0f` });
  const copy2 = await call(twin, { action: "nickname", nickname: name.toUpperCase().replace(/K/, "\u212a") });
  await call(twin, { action: "delete" });
  step("nobody can take a look-alike name", copy.failed && copy2.failed, JSON.stringify({ copy, copy2 }));
  const guestLogin = await call(stranger, { action: "login", nickname: name });
  step("a guest's login says nothing about the guest", guestLogin.email === "nobody@players.invalid", JSON.stringify(guestLogin));
  const known = await call(phone, { action: "account", nickname: name, password: "sunshine1" });
  step("a leaked password is refused", known.failed && /leak/.test(known.error), JSON.stringify(known));
  const saved = await call(phone, { action: "account", nickname: name, password: secret });
  step("a password is added", Boolean(saved.email), JSON.stringify(saved));

  const found = await call(laptop, { action: "login", nickname: name.toUpperCase() });
  const wrong = await laptop.auth.signInWithPassword({ email: found.email, password: "not the password" });
  step("a wrong password is refused", Boolean(wrong.error));
  const right = await laptop.auth.signInWithPassword({ email: found.email, password: secret });
  step("signing in on another device works", !right.error, right.error?.message);
  owner = laptop;
  const me = await call(laptop, { action: "me" });
  step("it is the same player, no longer a guest", me.nickname === name && me.guest === false, JSON.stringify(me));
  const synced = await call(laptop, { action: "sync", progress: { best: { score: 5, top: 9, games: 1 } }, set: "harbour" });
  step("progress is saved", synced.progress?.best?.top === 9 && synced.progress?.set === "harbour", JSON.stringify(synced));

  const cheat = await call(laptop, { action: "submit", mode: "daily", day, swipes: "zzz" });
  step("a made-up run is refused", cheat.failed && /refused/.test(cheat.error), JSON.stringify(cheat));
  const sent = await call(laptop, { action: "submit", mode: "daily", day, swipes });
  step("a real Daily gets its real score", sent.score === score, JSON.stringify({ sent, score }));
  const { data: rows, error } = await laptop.rpc("daily_board", { board: "daily", p_day: day, p_limit: 50 });
  step("the leaderboard shows it", !error && rows.some((r) => r.is_me && Number(r.score) === score), error?.message);
  const changed = await laptop.auth.updateUser({ password: second, current_password: secret });
  step("the password can be changed", !changed.error, changed.error?.message);
  for (const [who, sb] of [["a visitor", stranger], ["a player", laptop]]) {
    for (const t of ["profiles", "runs", "game_stats", "turns"]) {
      const seen = await sb.from(t).select("*").limit(1), put = await sb.from(t).insert({});
      step(`${who} can't read or write ${t}`, Boolean(seen.error && put.error), JSON.stringify([seen.data, put.data]));
    }
    for (const f of ["take_turn", "leaderboard", "daily_leaderboard"]) {
      const r = await sb.rpc(f, f === "take_turn" ? { p_key: "x", p_max: 1, p_seconds: 1 } : { board: "all", p_day: day, p_limit: 1 });
      step(`${who} can't call ${f}`, Boolean(r.error), JSON.stringify(r.data));
    }
  }
  const began = Date.now();
  const big = await fetch(`${url}/functions/v1/game`, { method: "POST", headers: { apikey: publishableKey, "Content-Type": "application/json" }, body: JSON.stringify({ action: "stats", x: "x".repeat(300_000) }) });
  step("a huge message is refused, quickly", big.status === 413 && Date.now() - began < 15_000, `${big.status} after ${Date.now() - began} ms`);
  const odd = await fetch(`${url}/functions/v1/game`, { method: "POST", headers: { apikey: publishableKey, "Content-Type": "application/json" }, body: "null" });
  step("a broken message is refused politely", odd.status === 400, odd.status);
  const claim = await stranger.auth.signUp({ email: `${randomBytes(8).toString("hex")}@players.invalid`, password: second });
  step("nobody can sign up with a made-up address", !claim.data?.session, JSON.stringify(claim.data));
  console.log("     (sign-up answered:", claim.error?.code ?? `user ${claim.data?.user?.id}`, ")");
} finally {
  const gone = await call(owner, { action: "delete" });
  step("the player is deleted again", gone.ok === true, JSON.stringify(gone));
}
console.log("The live game works.");
