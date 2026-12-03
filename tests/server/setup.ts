import { readdirSync, readFileSync } from "node:fs";
import { rng } from "@/lib/match/rng";
import { catalogue } from "@/lib/players";
import { fillXI } from "@/lib/rules/team";
import { connect, type Sql } from "@/server/db";
import { rpc } from "@/server/rpc";
import { seed } from "@/server/seed";
import type { Match, MatchMode } from "@/lib/types";

process.loadEnvFile(".env.local");

export const pool = () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url?.includes("game_tester")) throw new Error("TEST_DATABASE_URL must use the game_tester login");
  return connect(url, 12);
};

/** Builds fresh tables in game_test from the same file as the real ones. */
export async function reset(sql: Sql) {
  const [who] = await sql<{ schema: string }[]>`select current_schema() as schema`;
  if (who!.schema !== "game_test") throw new Error(`Refusing to reset ${who!.schema}`);
  await sql`drop table if exists game_test.matches, game_test.reigns, game_test.drafts, game_test.players, game_test.sessions, game_test.users cascade`;
  // Logins and access rules are for the real tables only.
  const files = readdirSync("supabase/migrations").filter((f) => !/_(roles|access)\.sql$/.test(f)).sort();
  for (const f of files) await sql.unsafe(readFileSync(`supabase/migrations/${f}`, "utf8").replaceAll("game.", "game_test."));
  await seed(sql);
}

export type Browser = { id: string; token: string | undefined; call: <T = unknown>(method: string, ...args: unknown[]) => Promise<T> };
/** Someone using the game. Nobody is signed in until a name is given. */
export async function browser(sql: Sql, name?: string): Promise<Browser> {
  const b: Browser = {
    id: "", token: undefined,
    call: (method, ...args) => rpc(sql, { token: b.token, set: (t) => { b.token = t; }, clear: () => { b.token = undefined; } }, method, args) as Promise<never>,
  };
  if (name) {
    await b.call("signIn", name, [], null);
    const [u] = await sql<{ id: string }[]>`select id from users where name = ${name} order by created_at desc limit 1`;
    b.id = u!.id;
  }
  return b;
}

/** A legal XI against whoever is champion now. Each seed gives a different one. */
export async function xiFor(b: Browser, n: number): Promise<string[]> {
  const { opponent } = await b.call<{ opponent: { xi: { id: string }[] } }>("getBuild", null);
  return fillXI([], catalogue, { locked: new Set(opponent.xi.map((p) => p.id)), lostXIs: [] }, rng(n))!.map((p) => p.id);
}

let n = 1;
export async function start(b: Browser, mode: MatchMode = "full"): Promise<string> {
  return b.call<string>("startMatch", mode, await xiFor(b, n++), null);
}
/** Gets a match past the toss. */
export async function toss(b: Browser, id: string): Promise<Match> {
  let m = await b.call<Match>("callToss", id, "heads");
  if (m.stage === "choose") m = await b.call<Match>("chooseInnings", id, "bowl");
  return m;
}
/** Forces a played match's result, so the rules around it can be tested. */
export async function force(sql: Sql, id: string, winner: "champion" | "challenger", dueInMs: number) {
  await sql`update matches set winner = ${winner}, due_at = clock_timestamp() + ${dueInMs} * interval '1 millisecond' where id = ${id}`;
}
/** A finished title match that counts as soon as anyone looks. */
export async function result(sql: Sql, b: Browser, winner: "champion" | "challenger", dueInMs = -1000) {
  const id = await start(b);
  await toss(b, id);
  await force(sql, id, winner, dueInMs);
  return id;
}
export const endShield = (sql: Sql) => sql`update reigns set shield_until = null where ended_at is null`;
export const attempts = async (b: Browser) => (await b.call<{ attempts: { left: number } }>("getHome")).attempts.left;
