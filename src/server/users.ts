import { createHash, randomBytes } from "node:crypto";
import { GameError } from "@/lib/api/GameApi";
import type { Lineup } from "@/lib/types";
import type { Sql } from "./db";

// Temporary sign-in: a name and a cookie. Google sign-in will replace `signIn`, setting users.auth_id.

export type User = { id: string; name: string; team_name: string | null; attempts: number; next_attempt_at: Date | null; ads_day: string | null; ads_used: number };

export const SESSION_DAYS = 180;
const hash = (token: string) => createHash("sha256").update(token).digest();

/** A display name, tidied. Two to twenty characters. */
export function cleanName(name: string): string {
  const clean = name.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  const length = [...clean].length;
  if (length < 2 || length > 20) throw new GameError("badRequest", "Names need 2 to 20 characters.");
  return clean;
}

/** A team name as stored: 2 to 30 characters, or null for "<name>’s XI". */
export function cleanTeamName(name: string | null): string | null {
  if (name === null) return null;
  const clean = name.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const length = [...clean].length;
  if (length < 2 || length > 30) throw new GameError("badRequest", "Team names need 2 to 30 characters.");
  return clean;
}

/** Creates an account and returns the secret for its cookie. A team built before signing in comes along. */
export async function signIn(sql: Sql, name: string, draft: { xi: string[]; lineup: Lineup | null } | null): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await sql.begin(async (tx) => {
    const [u] = await tx<{ id: string }[]>`insert into users (name) values (${cleanName(name)}) returning id`;
    await tx`insert into sessions (token_hash, user_id, expires_at) values (${hash(token)}, ${u!.id}, now() + ${SESSION_DAYS} * interval '1 day')`;
    if (draft) await tx`insert into drafts (user_id, xi, lineup) values (${u!.id}, ${draft.xi}, ${draft.lineup ? tx.json(draft.lineup) : null})`;
  });
  return token;
}

export async function userFor(sql: Sql, token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [u] = await sql<User[]>`
    select u.id, u.name, u.team_name, u.attempts, u.next_attempt_at, u.ads_day::text as ads_day, u.ads_used
    from sessions s join users u on u.id = s.user_id where s.token_hash = ${hash(token)} and s.expires_at > now()`;
  return u ?? null;
}

export async function signOut(sql: Sql, token: string | undefined) {
  if (token) await sql`delete from sessions where token_hash = ${hash(token)}`;
}
