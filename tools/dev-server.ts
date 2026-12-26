/**
 * A stand-in for Supabase on the developer's machine, for testing online features end to end: the real server function
 * code (supabase/functions/game/core.ts) on a small local Postgres (PGlite) set up with the real migrations. Only the
 * sign-in system is imitated, as far as the game uses it.
 *   npx vite-node tools/dev-server.ts   (port 5400; the browser tests send the game's Supabase calls here)
 * It keeps nothing: every start is an empty database.
 */
import { createServer, type IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import { handle } from "../supabase/functions/game/core";
import { database } from "./dev-db";

const { pg, db, board } = await database();
const tokens = new Map<string, string>(); // access or refresh token -> user id
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const userOf = async (id: string) => (await pg.query("select id, email from auth.users where id = $1", [id])).rows[0] as { id: string; email: string | null } | undefined;
const session = async (id: string) => {
  const u = (await userOf(id))!;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access = `${b64({ alg: "none" })}.${b64({ sub: id, exp, jti: randomUUID() })}.x`, refresh = randomUUID();
  tokens.set(access, id).set(refresh, id);
  return { access_token: access, refresh_token: refresh, token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id, email: u.email ?? "", is_anonymous: !u.email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" } };
};
const read = async (req: IncomingMessage) => {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
};
createServer(async (req, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
  const send = (body: unknown, status = 200) => void res.writeHead(status, { ...cors, "Content-Type": "application/json" }).end(body === null ? "" : JSON.stringify(body));
  if (req.method === "OPTIONS") return send("ok");
  try {
    const url = new URL(req.url!, "http://x"), path = url.pathname;
    const body = req.method === "GET" ? {} : await read(req);
    const uid = tokens.get((req.headers.authorization ?? "").replace("Bearer ", "")) ?? null;
    const me = uid ? await userOf(uid) : undefined;
    if (path === "/auth/v1/settings") return send({ external: { google: false } });
    if (path === "/auth/v1/signup") {
      const id = randomUUID();
      await pg.query("insert into auth.users (id) values ($1)", [id]);
      return send(await session(id));
    }
    if (path === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const id = tokens.get(body.refresh_token);
        return id && (await userOf(id)) ? send(await session(id)) : send({ error_code: "refresh_token_not_found", msg: "no" }, 400);
      }
      const u = (await pg.query("select id from auth.users where email = $1 and password = $2", [body.email, body.password])).rows[0] as { id: string } | undefined;
      return u ? send(await session(u.id)) : send({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
    }
    if (path === "/auth/v1/user" && req.method === "PUT") {
      if (!me) return send({ msg: "no" }, 401);
      await pg.query("update auth.users set password = $2 where id = $1", [me.id, body.password]);
      return send((await session(me.id)).user);
    }
    if (path === "/auth/v1/user") return me ? send((await session(me.id)).user) : send({ msg: "no" }, 401);
    if (path === "/auth/v1/logout") return res.writeHead(204, cors).end();
    if (path === "/functions/v1/game") {
      const r = await handle(db, me ? { id: me.id, guest: !me.email } : null, body, Date.now());
      return send(r.body, r.status);
    }
    if (path === "/rest/v1/rpc/daily_board") return send(await board(uid, body.board, body.p_day, body.p_limit));
    if (path === "/test/sql") return send((await pg.query(body.sql)).rows);
    send({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    send({ error: String(e) }, 500);
  }
}).listen(5400, "127.0.0.1", () => console.log("test server on 5400"));
