import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { database } from "../tools/dev-db";
import { handle, LIMITS, loginEmail } from "../supabase/functions/game/core";
import { canSwipe, DIRS, swipe } from "../src/engine/swipe";
import { dateOfDaily, startDaily } from "../src/engine/swipe-daily";
import { encodeSwipes } from "../src/engine/verify";
import type { Dir } from "../src/engine/swipe";

/** A real Daily run in one of a few styles; different styles give different scores. */
function run(day: number, style: number, max = Infinity) {
  let s = startDaily(dateOfDaily(day));
  const dirs: Dir[] = [];
  while (!s.over && dirs.length < max) {
    const order = style < 4 ? DIRS.map((_, i) => DIRS[(i + dirs.length + style) % 4]) : [DIRS[style % 4], ...DIRS];
    const d = order.find((x) => canSwipe(s, x))!;
    s = swipe(s, d)!.state;
    dirs.push(d);
  }
  return { swipes: encodeSwipes(dirs), score: s.score };
}

let d: Awaited<ReturnType<typeof database>>;
const noon = (day: number) => Date.UTC(2026, 11, day, 12);
async function player(name: string, guest = true) {
  const id = randomUUID();
  await d.pg.query("insert into auth.users (id) values ($1)", [id]);
  const user = { id, guest };
  const act = (body: Record<string, unknown>, now = noon(23)) => handle(d.db, user, body, now);
  const r = await act({ action: "nickname", nickname: name });
  return { id, user, act, r };
}
beforeAll(async () => {
  d = await database(); // the real migrations, each run twice
}, 60_000);

describe("the server", () => {
  it("names belong to one player", async () => {
    const a = await player("Abo Lel");
    expect(a.r.body).toMatchObject({ ok: true, nickname: "Abo Lel" });
    const b = await player("abo_lel");
    expect(b.r).toMatchObject({ status: 409 });
    expect((await a.act({ action: "nickname", nickname: "ABO LEL" })).status).toBe(200); // own name, new spelling
    expect((await player("no<b>")).r.status).toBe(400);
  });

  it("a visitor can do nothing but look up a login and send anonymous numbers", async () => {
    for (const action of ["me", "nickname", "account", "sync", "submit", "delete"]) expect((await handle(d.db, null, { action }, 0)).status).toBe(401);
    expect((await handle(d.db, null, { action: "stats", mode: "free", score: 1e99, swipes: -4, seconds: "x" }, 0)).status).toBe(200);
    expect((await d.pg.query("select score, swipes, seconds from game_stats")).rows).toEqual([{ score: 2_000_000_000, swipes: 0, seconds: 0 }]);
  });

  it("a guest adds a password once, and the login is found by name", async () => {
    const p = await player("Nour");
    expect((await p.act({ action: "account", nickname: "Nour", password: "short" })).status).toBe(400);
    expect((await p.act({ action: "account", nickname: "Nour", password: "olive tree 7" })).body).toMatchObject({ email: loginEmail(p.id) });
    expect((await handle(d.db, null, { action: "login", nickname: "NOUR" }, 0)).body.email).toBe(loginEmail(p.id));
    expect((await handle(d.db, null, { action: "login", nickname: "who?" }, 0)).body.email).toBe("nobody@players.invalid");
    const again = await handle(d.db, { id: p.id, guest: false }, { action: "account", nickname: "Nour", password: "another one 9" }, 0);
    expect(again.status).toBe(409);
  });

  it("a guest's login gives nothing away, and leaked passwords are refused", async () => {
    const p = await player("Quiet One");
    expect((await handle(d.db, null, { action: "login", nickname: "Quiet One" }, 0)).body.email).toBe("nobody@players.invalid");
    expect((await p.act({ action: "account", nickname: "Quiet One", password: "sunshine1" })).body.error).toMatch(/leak/);
    expect((await p.act({ action: "password", password: "iloveyou22" })).body.error).toMatch(/leak/);
    expect((await p.act({ action: "password", password: "quiet one" })).body.error).toMatch(/name/);
    expect((await p.act({ action: "password", password: "olive tree 7" })).status).toBe(200);
  });

  it("nobody can flood it: addresses, players and the day's statistics are counted", async () => {
    const stats = (from: string) => handle(d.db, null, { action: "stats", mode: "free" }, 0, from);
    await d.pg.query("insert into turns (key, used, ends) values ('stats:campus', $1, now() + interval '1 hour')", [LIMITS.statsPerAddress - 1]);
    expect((await stats("campus")).status).toBe(200);
    expect((await stats("campus")).status).toBe(429);
    expect((await stats("elsewhere")).status).toBe(200);
    await d.pg.query("update turns set used = $1 where key = 'stats'", [LIMITS.statsPerDay]);
    const before = (await d.pg.query("select count(*)::int as n from game_stats")).rows;
    expect((await stats("elsewhere")).status).toBe(429);
    expect((await d.pg.query("select count(*)::int as n from game_stats")).rows).toEqual(before);
    // the next day the count starts again, and old counters are cleared away
    await d.pg.query("update turns set ends = now() - interval '1 second'");
    expect((await stats("elsewhere")).status).toBe(200);
    expect((await d.pg.query("select key from turns order by key")).rows).toEqual([{ key: "stats" }, { key: "stats:elsewhere" }]);
    const p = await player("Renamer");
    for (let i = 1; i < LIMITS.namesPerPlayer; i++) expect((await p.act({ action: "nickname", nickname: `Renamer ${"abcdefghjkmnpqrstuv"[i - 1]}` })).status).toBe(200);
    expect((await p.act({ action: "nickname", nickname: "Renamer w" })).status).toBe(429);
  });

  it("days that haven't come yet are not kept", async () => {
    const p = await player("Tomorrow");
    const day = (n: number) => ({ [n]: { done: true, score: 9, stars: 1, top: 4, chain: 1, v: 2 } });
    const r = await p.act({ action: "sync", progress: { days: { ...day(22), ...day(23), ...day(400), ...day(99999) } } });
    expect(Object.keys((r.body.progress as { days: object }).days)).toEqual(["22", "23"]);
  });

  it("only real runs of open Dailies count, and only the first one", async () => {
    const p = await player("Rami");
    const first = run(23, 0), second = run(23, 1);
    const send = (day: number, swipes: string) => p.act({ action: "submit", mode: "daily", day, swipes });
    expect((await send(20, run(20, 0).swipes)).body.error).toMatch(/closed/);
    expect((await send(23, "xxxx")).body.error).toMatch(/refused/);
    expect((await send(23, first.swipes + "u")).body.error).toMatch(/refused/);
    expect((await send(23, first.swipes)).body).toMatchObject({ first: true, score: first.score });
    expect((await send(23, second.swipes)).body).toMatchObject({ first: false, score: first.score, kept: { swipes: first.swipes } });
  });

  it("progress from two devices is joined, and the newest tile set choice wins", async () => {
    const p = await player("Sync er");
    await p.act({ action: "sync", progress: { best: { score: 500, top: 9, games: 3 }, days: { "3": { done: true, score: 9, stars: 1, top: 4, chain: 1, v: 2 } } }, set: "harbour" });
    const r = await p.act({ action: "sync", progress: { best: { score: 100, top: 11, games: 1 } }, set: "clear" });
    expect(r.body.progress).toMatchObject({ best: { score: 500, top: 11, games: 3 }, set: "clear", days: { "3": { score: 9 } } });
  });

  it("deleting an account takes the name and every score with it", async () => {
    const p = await player("Gone Soon");
    await p.act({ action: "submit", mode: "daily", day: 23, swipes: run(23, 2).swipes });
    expect((await p.act({ action: "delete" })).status).toBe(200);
    expect((await d.pg.query("select 1 from runs where user_id = $1", [p.id])).rows).toEqual([]);
    expect((await player("gone soon")).r.status).toBe(200); // the name is free again
  });
});

describe("the leaderboard", () => {
  it("ranks today, the week and all time; hides hidden players; crowns last week's best; always shows you", async () => {
    await d.pg.exec("delete from runs; delete from profiles;");
    // players a to e; Daily scores by day. The week of 21 to 27 December, and the one before.
    const scores: Record<string, Record<number, number>> = {
      aaa: { 14: 500, 20: 500, 21: 100, 23: 300 },
      bbb: { 15: 900, 22: 250, 23: 300 },
      ccc: { 13: 9999, 23: 50 },
      ddd: { 16: 10 },
      eee: { 23: 99999 }, // a test player
    };
    const ids: Record<string, string> = {};
    let minute = 0;
    for (const [name, days] of Object.entries(scores)) {
      ids[name] = (await player(name)).id;
      for (const [day, score] of Object.entries(days))
        await d.pg.query("insert into runs (user_id, mode, day, swipes, score, top, best_chain, swipe_count, stars, created_at) values ($1, 'daily', $2, 'u', $3, 5, 1, 1, 1, $4)",
          [ids[name], Number(day), score, new Date(Date.UTC(2026, 11, Number(day), 10, minute++)).toISOString()]);
    }
    await d.pg.query("update profiles set hidden = true where id = $1", [ids.eee]);
    const see = async (who: string | null, board: string, limit = 50) =>
      (await d.board(who && ids[who], board, 23, limit)).map((r) => { const x = r as Record<string, unknown>; return [Number(x.rank), x.nickname, Number(x.score), Number(x.played), x.is_me, x.crown, Number(x.players)]; });

    // same score today: aaa got there first
    expect(await see("bbb", "daily")).toEqual([
      [1, "aaa", 300, 1, false, 1, 3],
      [2, "bbb", 300, 1, true, 2, 3],
      [3, "ccc", 50, 1, false, null, 3],
    ]);
    // Monday 21 to Sunday 27
    expect(await see(null, "week")).toEqual([
      [1, "bbb", 550, 2, false, 2, 3],
      [2, "aaa", 400, 2, false, 1, 3],
      [3, "ccc", 50, 1, false, null, 3],
    ]);
    expect((await see(null, "all")).map((r) => [r[1], r[2]])).toEqual([["ccc", 10049], ["bbb", 1450], ["aaa", 1400], ["ddd", 10]]);
    // a short list still shows where you are
    expect((await see("ccc", "daily", 1)).map((r) => r[1])).toEqual(["aaa", "ccc"]);
  });

  it("visitors can't read the tables themselves", async () => {
    for (const t of ["profiles", "runs", "game_stats", "turns"])
      await expect(d.pg.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query(`select * from ${t}`); })).rejects.toThrow(/permission denied/);
    for (const f of ["take_turn('x', 1, 1)", "leaderboard('all')", "daily_leaderboard('all', 1)"])
      await expect(d.pg.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query(`select * from ${f}`); })).rejects.toThrow(/permission denied/);
    // and a table or function added later starts closed too
    await d.pg.exec("create table later (x int); create function later_f() returns int language sql as 'select 1';");
    for (const q of ["select * from later", "select later_f()"])
      await expect(d.pg.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query(q); })).rejects.toThrow(/permission denied/);
  });
});
