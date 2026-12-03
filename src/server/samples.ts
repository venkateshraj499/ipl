import { createHash } from "node:crypto";
import type postgres from "postgres";
import { playMatch } from "@/lib/match/engine";
import { rng } from "@/lib/match/rng";
import { inputOf, MATCH_WINDOW, scores, type StoredMatch } from "@/lib/match/stored";
import { catalogue } from "@/lib/players";
import { autoLineup } from "@/lib/rules/lineup";
import { fillXI } from "@/lib/rules/team";
import { ARJUN, pastDates, pastReigns } from "@/lib/starters";
import type { Sql } from "./db";
import { ballSeed, teamName } from "./game";

// Made-up people and challenges, so a new game doesn't look empty. Each match is really played out by the engine, then kept if Arjun won it.
// Every id starts with SAMPLE, so they can be told apart and removed: see supabase/remove-samples.sql.

export const SAMPLE = "5a3b1e00-0000-4000-8000-";
const sampleId = (n: number) => SAMPLE + String(n).padStart(12, "0");
/** Challenger, and minutes ago the match ended. Newest first. */
const CHALLENGES: [string, number][] = [["Kiran", 24], ["Meera", 97], ["Sana", 263], ["Farhan", 548], ["Zoya", 1012], ["Priya", 1580], ["Nikhil", 2275], ["Ananya", 2830]];
const MIN = 60_000;

/** Resets the starting champions to their current teams and adds the sample records, or makes them again. Only for a game nobody has played yet. */
export async function addSamples(sql: Sql): Promise<{ challenges: number }> {
  return sql.begin(async (tx) => {
    const [real] = await tx`select 1 from matches where not starts_with(id::text, ${SAMPLE}) limit 1`;
    if (real) throw new Error("Real matches have been played, so samples can't be added.");
    const [reign] = await tx<{ id: string; user_id: string | null }[]>`select id, user_id from reigns where ended_at is null`;
    if (reign?.id !== "arjun" || reign.user_id) throw new Error("Arjun isn't champion, so samples can't be added.");

    const now = Date.now();
    const since = now - ARJUN.hours * 60 * MIN;
    const dates = new Map(pastDates(since).map((d) => [d.id, d]));
    for (const r of pastReigns) {
      const l = autoLineup(r.xi), d = dates.get(r.id)!;
      await tx`update reigns set batting = ${l.order}, overs = ${l.overs}, strength = ${r.strength}, defences = ${r.defences}, started_at = ${new Date(d.from)}, ended_at = ${new Date(d.to)} where id = ${r.id} and user_id is null`;
    }
    const champion = autoLineup(ARJUN.xi);
    await tx`update reigns set batting = ${champion.order}, overs = ${champion.overs}, strength = ${ARJUN.strength}, defences = ${CHALLENGES.length}, started_at = ${new Date(since)} where id = 'arjun'`;

    const locked = new Set(ARJUN.xi.map((p) => p.id));
    for (const [k, [name, ago]] of CHALLENGES.entries()) {
      const id = sampleId(k + 1);
      const l = autoLineup(fillXI([], catalogue, { locked, lostXIs: [] }, rng(k * 97 + 11))!);
      const settledAt = now - ago * MIN, startedAt = settledAt - 3 * MIN;
      const played = replay(id, (secret): StoredMatch => ({
        id, kind: "title", mode: "full", opponent: null, startedAt, champion: { name: ARJUN.name, ...champion }, challenger: { name, ...l }, teamName: teamName(name),
        face: "heads", call: "heads", tossWinner: "challenger", battingFirst: k % 2 ? "challenger" : "champion", seed: ballSeed(secret), everyBowler: false, decisions: [],
        playedAt: startedAt + MIN, outcome: "lost", settledAt, shieldUntil: null, defencesBefore: CHALLENGES.length - 1 - k,
      }));
      const { m, log, secret } = played, s = scores(log);
      const row = {
        user_id: id, reign_id: "arjun", mode: m.mode, secret, champion_name: m.champion.name, champion_order: champion.order, champion_overs: champion.overs,
        challenger_name: name, team_name: m.teamName, challenger_order: l.order, challenger_overs: l.overs, defences_before: m.defencesBefore,
        face: m.face, call: m.call, toss_winner: m.tossWinner, batting_first: m.battingFirst, started_at: new Date(startedAt), played_at: new Date(m.playedAt!),
        due_at: new Date(Math.min(m.playedAt! + MATCH_WINDOW, settledAt)), winner: log.result!.winner, champion_score: s.theirs, challenger_score: s.mine, margin: log.result!.margin,
        log: tx.json(log as unknown as postgres.JSONValue), outcome: m.outcome, settled_at: new Date(settledAt),
      };
      await tx`insert into users (id, name, created_at) values (${id}, ${name}, ${new Date(startedAt - 20 * MIN)}) on conflict (id) do update set name = excluded.name, created_at = excluded.created_at`;
      await tx`insert into matches ${tx({ id, ...row })} on conflict (id) do update set ${tx(row)}`;
    }
    return { challenges: CHALLENGES.length };
  });
}

/** Plays the match with one secret after another until the champion wins an ordinary-looking game. */
function replay(id: string, match: (secret: Buffer) => StoredMatch) {
  for (let k = 0; ; k++) {
    const secret = createHash("sha256").update(`${id}:${k}`).digest();
    const m = match(secret);
    const log = playMatch(inputOf(m));
    if (log.result!.winner === "champion" && log.innings.every((i) => i.score.runs >= 120)) return { m, log, secret };
  }
}
