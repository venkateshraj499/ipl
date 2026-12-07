import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { catalogue, playersOf } from "@/lib/players";
import { TITLE_RULES } from "@/lib/rules/title";
import type { BuildState, Decision, HomeState, League, Match, PracticeTeam, Profile, Reign } from "@/lib/types";
import { rng } from "@/lib/match/rng";
import { fillXI } from "@/lib/rules/team";
import { attempts, browser, endShield, force, pool, reset, result, start, toss, xiFor } from "./setup";

const sql = pool();
beforeAll(() => reset(sql));
beforeEach(async () => {
  await sql`truncate matches, drafts, sessions, users, reigns cascade`;
  const { seed } = await import("@/server/seed");
  await seed(sql);
});
afterAll(() => sql.end());

const asShipped = { ...TITLE_RULES };
// Most tests hand the crown on and challenge again straight away, so the new champion's setup time is off unless a test turns it on.
beforeEach(() => void (TITLE_RULES.groundMinutes = 0));
const setupOn = () => Object.assign(TITLE_RULES, { groundMinutes: 1, squadMinutes: 2 });
afterEach(() => void Object.assign(TITLE_RULES, asShipped));
const limit = () => void (TITLE_RULES.limitAttempts = true);

const code = (c: string) => expect.objectContaining({ code: c });
const home = (b: { call: <T>(m: string) => Promise<T> }) => b.call<HomeState>("getHome");

describe("accounts", () => {
  it("starts with a guest, Arjun as champion and no history", async () => {
    const b = await browser(sql);
    const h = await home(b);
    expect(h).toMatchObject({ viewer: null, viewerIsChampion: false, recent: [], activeMatch: null });
    expect(h.champion).toMatchObject({ name: "Arjun", defences: 0, protectedUntil: null });
    expect(h.champion.xi).toHaveLength(11);
    expect(await b.call("getProfile")).toBeNull();
  });

  it("signs in, keeps the team built as a guest, renames and signs out", async () => {
    const b = await browser(sql);
    const xi = await xiFor(b, 5);
    await b.call("signIn", "  Asha   Rao ", xi, null);
    expect((await home(b)).viewer).toEqual({ name: "Asha Rao" });
    expect((await b.call<{ draft: string[] }>("getBuild", null)).draft).toEqual(xi);
    await b.call("rename", "Asha");
    expect((await home(b)).viewer).toEqual({ name: "Asha" });
    const old = b.token;
    await b.call("signOut");
    expect((await home(b)).viewer).toBeNull();
    b.token = old;
    expect((await home(b)).viewer).toBeNull();
  });

  it("refuses bad names, and forged or expired cookies", async () => {
    const b = await browser(sql);
    for (const name of ["a", "   ", "x".repeat(21), "​​"]) await expect(b.call("signIn", name, [], null)).rejects.toEqual(code("badRequest"));
    b.token = "forged";
    expect((await home(b)).viewer).toBeNull();
    const c = await browser(sql, "Chitra");
    await sql`update sessions set expires_at = now() - interval '1 second'`;
    expect((await home(c)).viewer).toBeNull();
  });

  it("stores only a hash of the cookie", async () => {
    const b = await browser(sql, "Dev");
    const [s] = await sql<{ token_hash: Buffer }[]>`select token_hash from sessions`;
    expect(s!.token_hash.toString("base64url")).not.toBe(b.token);
    expect(s!.token_hash).toHaveLength(32);
  });

  it("keeps a draft per account", async () => {
    const a = await browser(sql, "Asha");
    const b = await browser(sql, "Bina");
    await a.call("saveDraft", (await xiFor(a, 1)).slice(0, 4), null);
    expect((await a.call<{ draft: string[] }>("getBuild", null)).draft).toHaveLength(4);
    expect((await b.call<{ draft: string[] }>("getBuild", null)).draft).toEqual([]);
  });
});

describe("starting a title match", () => {
  it("needs an account", async () => {
    const b = await browser(sql);
    await expect(b.call("startMatch", "full", await xiFor(b, 1), null)).rejects.toEqual(code("signIn"));
  });

  it("allows one match at a time", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b);
    expect((await home(b)).activeMatch).toBe(id);
    await expect(start(b)).rejects.toEqual(code("matchOpen"));
    expect((await sql`select 1 from matches`)).toHaveLength(1);
  });

  it("has no limit on matches, and leaves attempts saved earlier alone", async () => {
    const b = await browser(sql, "Asha");
    await sql`update users set attempts = 0, next_attempt_at = now() + interval '5 minutes'`;
    for (let i = 0; i < 7; i++) await result(sql, b, "champion");
    await start(b);
    const h = await home(b);
    expect(h.attempts).toMatchObject({ limited: false, nextAt: null });
    expect(h.champion.defences).toBe(7);
    await expect(b.call("claimAdAttempt")).rejects.toEqual(code("noAttempts"));
    expect(await sql`select attempts, next_attempt_at is null as full from users`).toEqual([{ attempts: 0, full: false }]);
  });

  it("uses one attempt when they're limited", async () => {
    limit();
    const b = await browser(sql, "Asha");
    await start(b);
    expect(await attempts(b)).toBe(4);
    await expect(start(b)).rejects.toEqual(code("matchOpen"));
    expect(await attempts(b)).toBe(4);
  });

  it("uses one attempt however many times it's pressed at once", async () => {
    limit();
    const b = await browser(sql, "Asha");
    const xi = await xiFor(b, 1);
    const tries = await Promise.allSettled(Array.from({ length: 8 }, () => b.call("startMatch", "full", xi, null)));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    expect(await attempts(b)).toBe(4);
    expect((await sql`select 1 from matches`)).toHaveLength(1);
  });

  it("checks the team on the server", async () => {
    const b = await browser(sql, "Asha");
    const xi = await xiFor(b, 3);
    const { opponent } = await b.call<{ opponent: { xi: { id: string }[] } }>("getBuild", null);
    const dear = [...catalogue].sort((x, y) => y.priceCr - x.priceCr).slice(0, 11).map((p) => p.id);
    const bad = [xi.slice(0, 10), [...xi.slice(0, 10), xi[0]!], [...xi.slice(0, 10), opponent.xi[0]!.id], [...xi.slice(0, 10), "nobody"], dear];
    for (const team of bad) await expect(b.call("startMatch", "full", team, null)).rejects.toEqual(code("illegalTeam"));
    expect((await sql`select 1 from matches`)).toHaveLength(0);
  });

  it("uses the database's prices, not the browser's", async () => {
    const xi = await xiFor(await browser(sql), 3);
    // Prices are kept for a minute, so each change is seen by a newly started server.
    const tryIt = async (name: string) => {
      const server = pool();
      const b = await browser(server, name);
      try {
        return await b.call("startMatch", "full", xi, null).then(() => "played", (e: { code: string; message: string }) => `${e.code}: ${e.message}`);
      } finally {
        await server.end();
      }
    };
    expect(await tryIt("Asha")).toBe("played");
    await sql`update players set price_cr = 60 where id in ${sql(xi.slice(0, 2))}`;
    expect(await tryIt("Bina")).toMatch(/illegalTeam: You’re ₹.*over budget/);
    await sql`update players set price_cr = 2`;
    await sql`update players set active = false where id = ${xi[0]!}`;
    expect(await tryIt("Chitra")).toMatch(/illegalTeam: .* can’t be picked any more/);
    const { seed } = await import("@/server/seed");
    await seed(sql);
    expect(await tryIt("Dev")).toBe("played");
  });

  it("stops at no attempts, and gives them back over time", async () => {
    limit();
    const b = await browser(sql, "Asha");
    await sql`update users set attempts = 0, next_attempt_at = now() + interval '5 minutes'`;
    await expect(start(b)).rejects.toEqual(code("noAttempts"));
    await sql`update users set next_attempt_at = now() - interval '1 minute'`;
    expect(await attempts(b)).toBe(1);
    await sql`update users set next_attempt_at = now() - interval '31 minutes'`;
    expect(await attempts(b)).toBe(3);
    await sql`update users set next_attempt_at = now() - interval '10 hours'`;
    expect((await home(b)).attempts).toMatchObject({ left: 5, nextAt: null });
    await start(b);
    expect(await attempts(b)).toBe(4);
  });

  it("limits ad attempts even when pressed at once", async () => {
    limit();
    const b = await browser(sql, "Asha");
    await sql`update users set attempts = 0, next_attempt_at = now() + interval '9 minutes'`;
    const tries = await Promise.allSettled(Array.from({ length: 6 }, () => b.call("claimAdAttempt")));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(3);
    expect((await home(b)).attempts).toMatchObject({ left: 3, adsLeft: 0 });
    await sql`update users set ads_day = ads_day - 1`;
    expect((await home(b)).attempts.adsLeft).toBe(3);
  });

  it("falls back to a legal line-up when the saved one isn't", async () => {
    const b = await browser(sql, "Asha");
    const xi = await xiFor(b, 4);
    const id = await b.call<string>("startMatch", "full", xi, { order: xi, overs: Array(20).fill(xi[0]) });
    const m = await b.call<Match>("getMatch", id);
    expect(m.challenger.order).toEqual(xi);
    expect(new Set(m.challenger.overs).size).toBeGreaterThanOrEqual(5);
  });
});

describe("playing", () => {
  it("plays a full match from the toss and replays the same", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b);
    const before = await b.call<Match>("getMatch", id);
    expect(before).toMatchObject({ stage: "call", log: null, outcome: null, toss: { face: null } });
    const m = await toss(b, id);
    expect(m.log!.result).not.toBeNull();
    // If its player never finishes watching, it counts once the match would have been abandoned.
    const [due] = await sql<{ s: string }[]>`select extract(epoch from due_at - played_at) as s from matches where id = ${id}`;
    expect(Number(due!.s)).toBeCloseTo(15 * 60, 0);
    expect(await b.call("getMatch", id)).toEqual(m);
    // Calling again changes nothing.
    expect(await b.call("callToss", id, "tails")).toEqual(m);
    expect(await b.call("chooseInnings", id, "bat")).toEqual(m);
  });

  it("never sends the secret", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b, "tactical");
    const m = await toss(b, id);
    const [r] = await sql<{ secret: Buffer }[]>`select secret from matches`;
    const sent = JSON.stringify(m);
    expect(r!.secret).toHaveLength(32);
    for (const s of [r!.secret.toString("hex"), r!.secret.toString("base64"), "seed", "secret"]) expect(sent).not.toContain(s);
  });

  it("gives every match its own randomness", async () => {
    const logs = new Set<string>();
    const xi = await xiFor(await browser(sql), 8);
    for (const name of ["Asha", "Bina", "Chitra"]) {
      const b = await browser(sql, name);
      const m = await toss(b, await b.call<string>("startMatch", "full", xi, null));
      logs.add(m.log!.innings[0]!.balls.map((x) => x.ball).join(""));
    }
    expect(logs.size).toBe(3);
  });

  it("plays a tactical match call by call, refusing calls that aren't on offer", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b, "tactical");
    let m = await toss(b, id);
    expect(m.log).toMatchObject({ result: null });
    const first = m.log!.pending!;
    const bad: Decision[] = [{ key: "9:9", intent: "attack" }, { key: first.key, bowler: m.champion.order[0]!, plan: "attack" }, first.kind === "bat" ? { key: first.key, bowler: m.challenger.order[0]!, plan: "attack" } : { key: first.key, intent: "attack" }];
    for (const d of bad) await expect(b.call("decide", id, d)).rejects.toEqual(code("tooLate"));
    let calls = 0;
    while (m.log!.pending) {
      const p = m.log!.pending;
      const balls = m.log!.innings.at(-1)!.balls;
      expect(balls.every((x) => x.over < p.over) || m.log!.innings.at(-1)!.balls.length === 0).toBe(true);
      m = await b.call<Match>("decide", id, p.recommended);
      expect(await b.call("decide", id, p.recommended).then((x) => (x as Match).log!.innings.length)).toBe(m.log!.innings.length);
      calls++;
    }
    expect(calls).toBeGreaterThanOrEqual(6);
    expect(m.log!.result).not.toBeNull();
    expect(await b.call("getMatch", id)).toEqual(m);
  });

  it("lets the user pick every bowler", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b, "tactical");
    await toss(b, id);
    let m = await b.call<Match>("setEveryBowler", id, true);
    expect(m.everyBowler).toBe(true);
    for (let k = 0; k < 60 && m.log!.pending; k++) m = await b.call<Match>("decide", id, m.log!.pending.recommended);
    expect(m.log!.result).not.toBeNull();
  });

  it("keeps unfinished matches private", async () => {
    const a = await browser(sql, "Asha");
    const b = await browser(sql, "Bina");
    const id = await start(a);
    for (const [method, ...args] of [["getMatch"], ["callToss", "heads"], ["chooseInnings", "bat"], ["settle"], ["setEveryBowler", true]]) await expect(b.call(method as string, id, ...args)).rejects.toEqual(code("notFound"));
    await expect((await browser(sql)).call("getMatch", id)).rejects.toEqual(code("notFound"));
    for (const x of ["nope", "'; drop table matches; --", "00000000-0000-0000-0000-000000000000"]) await expect(a.call("getMatch", x)).rejects.toEqual(code("notFound"));
  });

  it("lets anyone open a finished match from a shared link, without letting them play it", async () => {
    const a = await browser(sql, "Asha");
    const id = await result(sql, a, "champion");
    const mine = await a.call<Match>("settle", id);
    expect(mine).toMatchObject({ outcome: "lost", mine: true });
    for (const viewer of [await browser(sql), await browser(sql, "Bina")]) {
      const seen = await viewer.call<Match>("getMatch", id);
      expect(seen).toMatchObject({ outcome: "lost", mine: false });
      expect(seen.log).toEqual(mine.log);
      expect(JSON.stringify(seen)).not.toMatch(/secret/i);
      for (const [method, ...args] of [["callToss", "heads"], ["settle"], ["setEveryBowler", true]]) await expect(viewer.call(method as string, id, ...args)).rejects.toEqual(expect.objectContaining({ code: expect.stringMatching(/notFound|signIn/) }));
    }
  });

  it("plays out a match left alone for 15 minutes", async () => {
    const a = await browser(sql, "Asha");
    const id = await start(a, "tactical");
    await toss(a, id);
    const b = await browser(sql, "Bina");
    const untouched = await start(b);
    await sql`update matches set started_at = started_at - interval '16 minutes', played_at = played_at - interval '16 minutes'`;
    await home(await browser(sql));
    const rows = await sql<{ outcome: string; winner: string }[]>`select outcome, winner from matches`;
    expect(rows.every((r) => r.outcome !== null && r.winner !== null)).toBe(true);
    expect((await b.call<Match>("getMatch", untouched)).outcome).not.toBeNull();
    const late = await a.call<Match>("callToss", id, "heads");
    expect(late.outcome).not.toBeNull();
  });
});

describe("the crown", () => {
  it("counts a defence when the challenger loses, as soon as they've watched it", async () => {
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "champion", 60_000);
    expect((await home(b)).champion.defences).toBe(0);
    expect(await b.call<Match>("settle", id)).toMatchObject({ outcome: "lost", defencesBefore: 0 });
    await b.call("settle", id);
    const h = await home(b);
    expect(h.champion).toMatchObject({ name: "Arjun", defences: 1 });
    expect(h.recent).toHaveLength(1);
    expect(h.recent[0]).toMatchObject({ challenger: "Asha", champion: "Arjun", outcome: "defended" });
    expect(h.activeMatch).toBeNull();
  });

  it("gives a winner the crown the moment they've watched it, and nobody else can before then", async () => {
    setupOn();
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "challenger", 60_000);
    const other = await browser(sql, "Bina");
    expect((await home(other)).champion.name).toBe("Arjun");
    expect((await other.call<{ reigns: Reign[] }>("getReigns")).reigns).toHaveLength(1);
    expect((await b.call<Match>("settle", id)).outcome).toBe("won");
    const h = await home(other);
    expect(h.champion).toMatchObject({ name: "Asha", setupStage: "ground" });
    expect(h.champion.setupUntil! - h.now).toBeGreaterThan(55_000);
    expect(h.champion.setupUntil! - h.now).toBeLessThanOrEqual(60_000);
  });

  it("hands over the crown without a shield, so it can be challenged at once", async () => {
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "challenger");
    const other = await browser(sql, "Bina");
    expect((await home(other)).champion).toMatchObject({ name: "Asha", protectedUntil: null });
    expect(await b.call<Match>("getMatch", id)).toMatchObject({ outcome: "won", shieldUntil: null });
    expect((await b.call<Profile>("getProfile")).reign).toMatchObject({ protectedUntil: null });
    await expect(start(b)).rejects.toEqual(code("isChampion"));
    await result(sql, other, "challenger");
    expect((await home(b)).champion.name).toBe("Bina");
    // Having lost it, the old champion can try again at once.
    await start(b);
  });

  it("ignores a shield given before they were switched off", async () => {
    TITLE_RULES.shieldMinutes = 45;
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "challenger");
    const other = await browser(sql, "Bina");
    await expect(start(other)).rejects.toEqual(code("shield"));
    TITLE_RULES.shieldMinutes = 0;
    expect((await home(other)).champion).toMatchObject({ name: "Asha", protectedUntil: null });
    expect((await b.call<Match>("getMatch", id)).shieldUntil).toBeNull();
    expect((await b.call<Profile>("getProfile")).reign).toMatchObject({ protectedUntil: null });
    await start(other);
  });

  it("hands over the crown with a shield when there is one, even if nobody is watching", async () => {
    TITLE_RULES.shieldMinutes = 45;
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "challenger");
    const other = await browser(sql, "Bina");
    const h = await home(other);
    expect(h.champion).toMatchObject({ name: "Asha", teamName: "Asha’s XI", defences: 0 });
    expect(h.champion.protectedUntil! - h.now).toBeGreaterThan(44 * 60_000);
    const m = await b.call<Match>("getMatch", id);
    expect(h.champion.xi.map((p) => p.id)).toEqual(m.challenger.order);
    expect(m).toMatchObject({ outcome: "won", shieldUntil: h.champion.protectedUntil });
    await expect(start(other)).rejects.toEqual(code("shield"));
    await expect(start(b)).rejects.toEqual(code("isChampion"));
    expect((await home(b)).viewerIsChampion).toBe(true);
    await endShield(sql);
    await start(other);
  });

  it("gives the crown to exactly one of several winners, and the rest get their attempt back", async () => {
    limit();
    for (let round = 0; round < 4; round++) {
      const players = await Promise.all(["Asha", "Bina", "Chitra", "Dev", "Esha"].map((n) => browser(sql, `${n} ${round}`)));
      const ids: string[] = [];
      for (const p of players) ids.push(await result(sql, p, "challenger", 60_000));
      // Due in reverse order of who asks first.
      for (const [i, id] of ids.entries()) await force(sql, id, "challenger", -1000 * (i + 1));
      const before = await sql<{ n: number }[]>`select count(*)::int as n from reigns`;
      const all = await Promise.all(players.map((p, i) => p.call<Match>("settle", ids[i]!)));
      expect(all.map((m) => m.outcome)).toEqual(["exhibition", "exhibition", "exhibition", "exhibition", "won"]);
      const after = await sql<{ n: number; open: number }[]>`select count(*)::int as n, (count(*) filter (where ended_at is null))::int as open from reigns`;
      expect(after[0]).toEqual({ n: before[0]!.n + 1, open: 1 });
      expect(await Promise.all(players.map(attempts))).toEqual([5, 5, 5, 5, 4]);
      expect((await home(players[0]!)).champion.name).toBe(`Esha ${round}`);
    }
  });

  it("refuses a second winner of the same reign in the database itself", async () => {
    const a = await browser(sql, "Asha");
    const b = await browser(sql, "Bina");
    const x = await result(sql, a, "challenger", 60_000);
    const y = await result(sql, b, "challenger", 60_000);
    await sql`update matches set outcome = 'won', settled_at = now() where id = ${x}`;
    await expect(sql`update matches set outcome = 'won', settled_at = now() where id = ${y}`).rejects.toThrow(/matches_one_win/);
    await expect(sql`insert into reigns (name, team_name, batting, overs) select name, team_name, batting, overs from reigns where ended_at is null`).rejects.toThrow(/reigns_one_champion/);
  });

  it("refuses a half-recorded result", async () => {
    const id = await result(sql, await browser(sql, "Asha"), "champion", 60_000);
    await expect(sql`update matches set margin = null where id = ${id}`).rejects.toThrow(/matches_complete_result/);
  });

  it("survives many people starting and settling at once", async () => {
    const players = await Promise.all(Array.from({ length: 8 }, (_, i) => browser(sql, `Player ${i}`)));
    await Promise.all(players.map(async (p, i) => {
      const id = await start(p);
      await toss(p, id);
      await force(sql, id, i % 3 === 0 ? "challenger" : "champion", -i);
      await Promise.all([p.call("settle", id), home(p), p.call("getProfile"), p.call("getReigns")]);
    }));
    const [r] = await sql<{ open: number; won: number; unsettled: number }[]>`select (select count(*)::int from reigns where ended_at is null) as open, (select count(*)::int from matches where outcome = 'won') as won, (select count(*)::int from matches where outcome is null) as unsettled`;
    expect(r).toEqual({ open: 1, won: 1, unsettled: 0 });
  });

  it("makes a loser change 3 players", async () => {
    const b = await browser(sql, "Asha");
    const id = await result(sql, b, "champion");
    const lost = (await b.call<Match>("getMatch", id)).challenger.order;
    expect((await b.call<{ lostXIs: string[][] }>("getBuild", null)).lostXIs).toEqual([lost]);
    await expect(b.call("startMatch", "full", lost, null)).rejects.toEqual(code("illegalTeam"));
    await start(b);
  });

  it("records it all in the profile, Hall of Fame and practice list", async () => {
    const a = await browser(sql, "Asha");
    const won = await result(sql, a, "challenger");
    await home(a);
    const b = await browser(sql, "Bina");
    await result(sql, b, "champion");
    const p = await a.call<Profile>("getProfile");
    expect(p).toMatchObject({ viewer: { name: "Asha" }, titleWins: 1, bestReign: 1, played: 1, won: 1, lastLostXI: null, reign: { defences: 1 } });
    expect(p.history).toMatchObject([{ id: won, kind: "title", opponent: "Arjun", outcome: "won" }]);
    expect((await b.call<Profile>("getProfile")).lastLostXI).toHaveLength(11);
    const { reigns } = await b.call<{ reigns: Reign[] }>("getReigns");
    expect(reigns.map((r) => r.name)).toEqual(["Asha", "Arjun"]);
    expect(reigns[0]).toMatchObject({ to: null, tookFrom: "Arjun", lostTo: null, defences: 1 });
    expect(reigns[1]).toMatchObject({ lostTo: "Asha", defences: 0 });
    const teams = await b.call<PracticeTeam[]>("getPracticeTeams");
    expect(teams.map((t) => t.id)).toContain("arjun");
    expect(teams.map((t) => t.name)).not.toContain("Asha");
    expect((await b.call<{ opponent: { name: string } }>("getBuild", "arjun")).opponent.name).toBe("Arjun");
    await expect(b.call("getBuild", reigns[0]!.id)).rejects.toEqual(code("notFound"));
    await a.call("rename", "Asha R");
    expect((await home(b)).champion).toMatchObject({ name: "Asha R", teamName: "Asha R’s XI" });
  });

  it("lists the title results that count for the table, without exhibitions or user ids", async () => {
    const a = await browser(sql, "Asha");
    const b = await browser(sql, "Bina");
    const x = await result(sql, a, "challenger", 60_000);
    const y = await result(sql, b, "challenger", 60_000);
    await force(sql, x, "challenger", -2000);
    await force(sql, y, "challenger", -1000);
    expect((await a.call<Match>("settle", x)).outcome).toBe("won");
    expect((await b.call<Match>("settle", y)).outcome).toBe("exhibition");
    const c = await browser(sql, "Chitra");
    const z = await result(sql, c, "champion");
    await home(c);
    const l = await b.call<League>("getLeague");
    const asha = l.people.findIndex((p) => p.name === "Asha");
    const chitra = l.people.findIndex((p) => p.name === "Chitra");
    expect(l.people).toHaveLength(2);
    expect(l.people[asha]).toEqual({ name: "Asha", teamName: "Asha’s XI", you: false, champion: true });
    expect(l.people[chitra]).toEqual({ name: "Chitra", teamName: "Chitra’s XI", you: false, champion: false });
    // Arjun is a sample champion: his defence would go to no one.
    expect(l.results).toEqual([
      { id: x, challenger: asha, champion: null, won: true, at: expect.any(Number) },
      { id: z, challenger: chitra, champion: asha, won: false, at: expect.any(Number) },
    ]);
    expect(l.results[0]!.at).toBeLessThanOrEqual(l.results[1]!.at);
    expect((await a.call<League>("getLeague")).people[asha]!.you).toBe(true);
    // An exhibition isn't a match played, so it doesn't drag down the win rate.
    expect(await b.call<Profile>("getProfile")).toMatchObject({ played: 0, won: 0 });
  });

  it("lets a user name their team, and keeps it through a rename", async () => {
    const a = await browser(sql, "Asha");
    await result(sql, a, "challenger");
    await home(a);
    await a.call("setTeamName", "  Chennai   Chargers ");
    expect((await home(a)).champion).toMatchObject({ name: "Asha", teamName: "Chennai Chargers" });
    expect((await a.call<Profile>("getProfile")).viewer).toEqual({ name: "Asha", teamName: "Chennai Chargers" });
    await a.call("rename", "Asha R");
    expect((await home(a)).champion).toMatchObject({ name: "Asha R", teamName: "Chennai Chargers" });
    await a.call("setTeamName", null);
    expect((await home(a)).champion.teamName).toBe("Asha R’s XI");
    for (const bad of ["x", "y".repeat(31), 5]) await expect(a.call("setTeamName", bad)).rejects.toEqual(code("badRequest"));
    await expect((await browser(sql)).call("setTeamName", "Guests")).rejects.toEqual(code("signIn"));
  });

  it("numbers each person's reigns, and the champion keeps their chosen keeper", async () => {
    const a = await browser(sql, "Asha");
    const xi = await xiFor(a, 77);
    const players = catalogue.filter((p) => xi.includes(p.id));
    const keepers = players.filter((p) => p.keeper);
    const keeper = keepers.at(-1)!.id;
    const id = await a.call<string>("startMatch", "full", xi, { order: xi, overs: [], keeper });
    expect((await a.call<Match>("getMatch", id)).challenger.keeper).toBe(keeper);
    await toss(a, id);
    await force(sql, id, "challenger", -1000);
    await home(a);
    const b = await browser(sql, "Bina");
    const theirs = await start(b);
    expect((await b.call<Match>("getMatch", theirs)).champion.keeper).toBe(keeper);
    await toss(b, theirs);
    await force(sql, theirs, "challenger", -1000);
    await home(b);
    await result(sql, a, "challenger");
    await home(a);
    const { reigns } = await a.call<{ reigns: Reign[] }>("getReigns");
    expect(reigns.map((r) => [r.name, r.reignNo])).toEqual([["Asha", 2], ["Bina", 1], ["Asha", 1], ["Arjun", 1]]);
  });
});

describe("grounds", () => {
  /** The winning XI with its last `k` batters swapped for players who weren't in it. */
  const swap = (winning: string[], k: number, seed = 9) =>
    fillXI(playersOf(winning.slice(0, 11 - k)), catalogue, { locked: new Set(winning.slice(11 - k)), lostXIs: [], keep: { from: new Set(winning), changes: k } }, rng(seed))!.map((p) => p.id);

  it("starts Arjun on the Batting Belter and plays every title match there", async () => {
    const b = await browser(sql, "Asha");
    expect((await home(b)).champion).toMatchObject({ ground: "belter", setupUntil: null, setupStage: null, wonOn: null });
    expect((await b.call<BuildState>("getBuild", null)).ground).toBe("belter");
    const id = await start(b);
    expect((await b.call<Match>("getMatch", id)).ground).toBe("belter");
  });

  it("gives a new champion a minute to pick another ground, then time to choose their XI, and nobody can challenge until they lock in", async () => {
    setupOn();
    const a = await browser(sql, "Asha");
    await result(sql, a, "challenger");
    const b = await browser(sql, "Bina");
    const h = await home(b);
    expect(h.champion).toMatchObject({ name: "Asha", wonOn: "belter", setupStage: "ground" });
    expect(h.champion.ground).not.toBe("belter");
    await expect(start(b)).rejects.toEqual(code("setup"));
    await expect(a.call("lockDefence", null, null)).rejects.toEqual(code("badRequest"));
    await expect(a.call("pickGround", "belter")).rejects.toEqual(code("badRequest"));
    await expect(b.call("pickGround", "dust")).rejects.toEqual(code("notFound"));
    await a.call("pickGround", "dust");
    const s = await home(b);
    expect(s.champion).toMatchObject({ ground: "dust", setupStage: "squad" });
    expect(s.champion.setupUntil! - s.now).toBeGreaterThan(115_000);
    await expect(a.call("pickGround", "green")).rejects.toEqual(code("tooLate"));
    await expect(start(b)).rejects.toEqual(code("setup"));
    await a.call("lockDefence", null, null);
    expect((await home(b)).champion).toMatchObject({ ground: "dust", setupUntil: null, setupStage: null });
    const id = await start(b);
    expect((await b.call<Match>("getMatch", id)).ground).toBe("dust");
    await expect(a.call("lockDefence", null, null)).rejects.toEqual(code("tooLate"));
    const { reigns } = await b.call<{ reigns: Reign[] }>("getReigns");
    expect(reigns.map((r) => r.ground)).toEqual(["dust", "belter"]);
  });

  it("picks a new champion's ground at random, never the one they won on", async () => {
    const [a, b] = await Promise.all([browser(sql, "Asha"), browser(sql, "Bina")]);
    const grounds: string[] = ["belter"];
    for (let k = 0; k < 8; k++) {
      await result(sql, k % 2 ? b : a, "challenger");
      const c = (await home(a)).champion;
      expect(c.wonOn).toBe(grounds.at(-1));
      expect(c.ground).not.toBe(c.wonOn);
      grounds.push(c.ground!);
    }
    expect(new Set(grounds).size).toBeGreaterThan(2);
  });

  it("lets the new champion change up to 3 players, under the usual rules", async () => {
    setupOn();
    const a = await browser(sql, "Asha");
    const won = await result(sql, a, "challenger");
    const winning = (await a.call<Match>("getMatch", won)).challenger.order;
    const build = await a.call<BuildState>("getBuild", "defend");
    expect(build).toMatchObject({ opponent: { id: "defend", xi: [] }, lostXIs: [], keep: { from: winning, changes: 3 } });
    expect([...build.draft].sort()).toEqual([...winning].sort());
    await expect((await browser(sql, "Bina")).call("getBuild", "defend")).rejects.toEqual(code("notFound"));
    await a.call("pickGround", "big");
    await expect(a.call("lockDefence", swap(winning, 4), null)).rejects.toEqual(code("illegalTeam"));
    await expect(a.call("lockDefence", winning.slice(0, 10), null)).rejects.toEqual(code("illegalTeam"));
    const three = swap(winning, 3);
    expect(three.filter((id) => !winning.includes(id))).toHaveLength(3);
    await a.call("lockDefence", three, null);
    expect((await home(a)).champion).toMatchObject({ ground: "big", setupStage: null });
    expect((await home(a)).champion.xi.map((p) => p.id).sort()).toEqual([...three].sort());
    await expect(a.call("getBuild", "defend")).rejects.toEqual(code("tooLate"));
  });

  it("keeps the winning XI on the random ground if time runs out picking one", async () => {
    setupOn();
    const a = await browser(sql, "Asha");
    const won = await result(sql, a, "challenger");
    const picked = (await home(a)).champion.ground;
    await sql`update reigns set setup_until = clock_timestamp() - interval '1 second' where ended_at is null`;
    const b = await browser(sql, "Bina");
    const h = await home(b);
    expect(h.champion).toMatchObject({ ground: picked, setupUntil: null, setupStage: null });
    expect(h.champion.xi.map((p) => p.id)).toEqual((await a.call<Match>("getMatch", won)).challenger.order);
    await expect(a.call("pickGround", "dew")).rejects.toEqual(code("tooLate"));
    const id = await start(b);
    expect((await b.call<Match>("getMatch", id)).ground).toBe(picked);
  });

  it("keeps the winning XI if time runs out choosing it", async () => {
    setupOn();
    const a = await browser(sql, "Asha");
    const won = await result(sql, a, "challenger");
    const winning = (await a.call<Match>("getMatch", won)).challenger.order;
    await a.call("pickGround", "green");
    await a.call("saveDraft", swap(winning, 2), null);
    await sql`update reigns set setup_until = clock_timestamp() - interval '1 second' where ended_at is null`;
    const h = await home(a);
    expect(h.champion).toMatchObject({ ground: "green", setupStage: null });
    expect(h.champion.xi.map((p) => p.id)).toEqual(winning);
    await expect(a.call("lockDefence", null, null)).rejects.toEqual(code("tooLate"));
  });
});

describe("starting again", () => {
  const fresh = readFileSync("supabase/start-fresh.sql", "utf8").replaceAll("game.", "game_test.").replace(/update public\.live.*\n/, "").replace(/^(begin|commit);$/gm, "");
  it("leaves Arjun as the only champion, and refuses to delete matches nobody agreed to lose", async () => {
    const a = await browser(sql, "Asha");
    await result(sql, a, "challenger");
    await expect(sql.unsafe(fresh)).rejects.toThrow("1 real title matches would be lost");
    expect((await home(a)).champion.name).toBe("Asha");
    await sql.unsafe(fresh.replace("int := 0", "int := 1"));
    const h = await home(a);
    expect(h.champion).toMatchObject({ name: "Arjun", defences: 0, protectedUntil: null });
    expect(h.recent).toEqual([]);
    expect(h.viewer).toMatchObject({ name: "Asha" });
    const { reigns } = await a.call<{ reigns: Reign[] }>("getReigns");
    expect(reigns).toMatchObject([{ id: "arjun", tookFrom: null, lostTo: null, to: null }]);
    await start(a);
  });
});

describe("requests", () => {
  it("refuses anything malformed", async () => {
    const b = await browser(sql, "Asha");
    const id = await start(b, "tactical");
    const calls: [unknown, ...unknown[]][] = [
      ["nope"], ["constructor"], [null], ["startMatch"], ["startMatch", "fast", [], null], ["startMatch", "full", "x", null], ["startMatch", "full", [1], null],
      ["startMatch", "full", Array(50).fill("a"), null], ["callToss", id, "edge"], ["callToss", id], ["callToss", 5, "heads"], ["chooseInnings", id, {}],
      ["decide", id, null], ["decide", id, "x"], ["decide", id, { key: 1, intent: "attack" }], ["decide", id, { key: "0:0", intent: "win" }], ["decide", id, { key: "0:0", bowler: {}, plan: null }],
      ["setEveryBowler", id, "yes"], ["saveDraft", [], { order: ["a", "a"], overs: [] }], ["saveDraft", [], 7], ["rename", ""], ["rename", { name: "x" }], ["getBuild", 3], ["signIn", "Again", [], null],
      ["setTeamName", "x"], ["setTeamName", {}], ["startMatch", "full", [], { order: [], overs: [], keeper: 5 }],
      ["pickGround"], ["pickGround", "moon"], ["pickGround", { ground: "dust" }], ["lockDefence"], ["lockDefence", "x", null], ["lockDefence", [1], null], ["lockDefence", null, { order: ["a", "a"], overs: [] }],
    ];
    for (const [method, ...args] of calls) await expect(b.call(method as string, ...args), JSON.stringify([method, ...args])).rejects.toEqual(code("badRequest"));
    expect((await sql`select id from matches`)).toEqual([{ id }]);
  });
});
