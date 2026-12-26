/** The local test database: the real migrations on a small Postgres that runs in this process (PGlite), and the
 *  server function's Db interface connected to it. Used by tests/server.test.ts and tools/dev-server.ts. */
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../supabase/functions/game/core";

const PG_UNIQUE = "23505";
export async function database() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text unique, password text, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) {
    const sql = readFileSync(new URL(f, dir), "utf8");
    await pg.exec(sql);
    await pg.exec(sql); // every migration must be safe to run twice
  }
  const one = async <T>(sql: string, args: unknown[]) => ((await pg.query(sql, args)).rows[0] as T) ?? null;
  const db: Db = {
    profile: (id) => one("select id, nickname, progress from profiles where id = $1", [id]),
    byName: (key) => one("select p.id, u.email is not null as saved from profiles p join auth.users u on u.id = p.id where name_key = $1", [key]),
    allow: async (key, max, seconds) => (await one<{ ok: boolean }>("select take_turn($1, $2, $3) as ok", [key, max, seconds]))!.ok,
    leaked: async (password) => /^(iloveyou|sunshine|football)/i.test(password), // stands in for the list of leaked passwords
    saveName: async (id, nickname, key) => {
      try {
        await pg.query("insert into profiles (id, nickname, name_key) values ($1, $2, $3) on conflict (id) do update set nickname = $2, name_key = $3", [id, nickname, key]);
        return "ok";
      } catch (e) {
        if ((e as { code?: string }).code === PG_UNIQUE) return "taken";
        throw e;
      }
    },
    saveProgress: async (id, p) => void (await pg.query("update profiles set progress = $2 where id = $1", [id, JSON.stringify(p)])),
    addDaily: async (r) => {
      try {
        await pg.query("insert into runs (user_id, mode, day, swipes, score, top, best_chain, swipe_count, stars) values ($1, 'daily', $2, $3, $4, $5, $6, $7, $8)",
          [r.user_id, r.day, r.swipes, r.score, r.top, r.best_chain, r.swipe_count, r.stars]);
        return true;
      } catch (e) {
        if ((e as { code?: string }).code === PG_UNIQUE) return false;
        throw e;
      }
    },
    dailyOf: (id, day) => one("select score, stars, top, best_chain, swipes from runs where user_id = $1 and mode = 'daily' and day = $2", [id, day]),
    addStats: async (row) => {
      const k = Object.keys(row);
      await pg.query(`insert into game_stats (${k.join(", ")}) values (${k.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));
    },
    setLogin: async (id, email, password) => void (await pg.query("update auth.users set email = $2, password = $3 where id = $1", [id, email, password])),
    removeUser: async (id) => void (await pg.query("delete from auth.users where id = $1", [id])),
  };
  const board = async (uid: string | null, name: string, day: number, limit: number) =>
    pg.transaction(async (tx) => {
      await tx.query("select set_config('test.uid', $1, true)", [uid ?? ""]);
      await tx.exec("set local role anon"); // as a visitor: proves the permissions are right
      return (await tx.query("select * from daily_board($1, $2, $3)", [name, day, limit])).rows;
    });
  return { pg, db, board };
}

