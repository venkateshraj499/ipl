import { createHmac, randomBytes, randomInt } from "node:crypto";
import type postgres from "postgres";
import { GameError } from "@/lib/api/GameApi";
import { playMatch } from "@/lib/match/engine";
import { GROUND_IDS, groundOf, type GroundId } from "@/lib/match/grounds";
import type { Seed } from "@/lib/match/rng";
import { ABANDONED, callToss, chooseInnings, decided, dueAt, everyBowler, finished, inputOf, scores, shortMargin, started, view, type StoredMatch } from "@/lib/match/stored";
import { isPlayer, playersOf } from "@/lib/players";
import { lineupIssues, reconcile } from "@/lib/rules/lineup";
import { changesMade, teamIssues } from "@/lib/rules/team";
import { MAX_ATTEMPTS, NO_LIMIT, TITLE_RULES } from "@/lib/rules/title";
import { practiceTeams } from "@/lib/starters";
import { type Attempts, type BuildState, type Challenge, type Champion, type SetupStage, type Coin, DEFEND, type Decision, type DecisionPoint, type HomeState, type League, type Lineup, type Match, type MatchLog, type MatchMode, type MatchOutcome, type MatchSummary, type Opponent, type PracticeTeam, type Profile, type Reign, type Side } from "@/lib/types";
import type { Db, Sql } from "./db";
import type { User } from "./users";

const MIN = 60_000;
const REGEN = 15 * MIN;
const ADS_A_DAY = 3;
const LOST_XIS = 10;
const HISTORY = 50;
const REIGNS = 200;

const json = (x: unknown) => x as postgres.JSONValue;
const ms = (d: Date) => d.getTime();

// ---------- Attempts

export function attemptsAt(u: Pick<User, "attempts" | "next_attempt_at" | "ads_day" | "ads_used">, now: number): Attempts {
  if (!TITLE_RULES.limitAttempts) return NO_LIMIT;
  let left = u.attempts;
  let nextAt = u.next_attempt_at ? ms(u.next_attempt_at) : null;
  while (nextAt !== null && nextAt <= now && left < MAX_ATTEMPTS) {
    left++;
    nextAt += REGEN;
  }
  if (left >= MAX_ATTEMPTS) nextAt = null;
  return { limited: true, left, max: MAX_ATTEMPTS, nextAt, adsLeft: u.ads_day === dayIn(now) ? Math.max(0, ADS_A_DAY - u.ads_used) : ADS_A_DAY };
}
/** The date in India, where the ad limit resets at midnight. */
const dayIn = (now: number) => new Date(now + 330 * MIN).toISOString().slice(0, 10);

const USER = "id, name, team_name, attempts, next_attempt_at, ads_day::text as ads_day, ads_used";

async function lockUser(tx: Db, id: string): Promise<{ user: User; now: number }> {
  const [row] = await tx<(User & { now: Date })[]>`select ${tx.unsafe(USER)}, clock_timestamp() as now from users where id = ${id} for update`;
  if (!row) throw new GameError("signIn", "Sign in again to continue.");
  return { user: row, now: ms(row.now) };
}
/** Adds attempts (or takes them, if negative), never above the limit. */
async function changeAttempts(tx: Db, u: User, by: number, now: number, ad = false) {
  if (!TITLE_RULES.limitAttempts) return;
  const a = attemptsAt(u, now);
  const left = Math.min(MAX_ATTEMPTS, a.left + by);
  const nextAt = left === MAX_ATTEMPTS ? null : (a.nextAt ?? now + REGEN);
  const ads = ADS_A_DAY - a.adsLeft + (ad ? 1 : 0);
  await tx`update users set attempts = ${left}, next_attempt_at = ${nextAt === null ? null : new Date(nextAt)}, ads_day = ${dayIn(now)}::text::date, ads_used = ${ads} where id = ${u.id}`;
}

// ---------- Reigns

type ReignRow = {
  id: string; number: number; user_id: string | null; name: string; team_name: string; batting: string[]; overs: string[];
  defences: number; strength: number; started_at: Date; shield_until: Date | null; ended_at: Date | null; keeper: string | null;
  ground: GroundId | null; won_on: GroundId | null; setup_until: Date | null; ground_at: Date | null;
};

async function currentReign(sql: Db): Promise<ReignRow> {
  const [r] = await sql<ReignRow[]>`select * from reigns where ended_at is null`;
  if (!r) throw new Error("There is no champion. Run npm run db:seed.");
  return r;
}
/** When a saved shield ends. One given before the rule was switched off no longer counts. */
const shieldEnd = (until: Date | null) => (until && TITLE_RULES.shieldMinutes > 0 ? ms(until) : null);
function shieldOf(r: ReignRow, now: number): number | null {
  const end = shieldEnd(r.shield_until);
  return end !== null && end > now ? end : null;
}

/** When the champion's setup ends, while it is still open. */
const setupOf = (r: ReignRow, now: number): number | null => (r.setup_until && ms(r.setup_until) > now ? ms(r.setup_until) : null);
/** First the ground is picked, then the XI. */
const stageOf = (r: ReignRow, now: number): SetupStage | null => (setupOf(r, now) === null ? null : r.ground_at ? "squad" : "ground");

const championOf = (r: ReignRow, now: number): Champion => ({
  name: r.name, teamName: r.team_name, xi: playersOf(r.batting), defences: r.defences, since: ms(r.started_at), protectedUntil: shieldOf(r, now),
  ground: r.ground, setupUntil: setupOf(r, now), setupStage: stageOf(r, now), wonOn: r.won_on,
});
const opponentOf = (r: ReignRow, id: string | null): Opponent => ({
  id, name: r.name, teamName: r.team_name, xi: playersOf(r.batting), lineup: { order: r.batting, overs: r.overs, keeper: r.keeper }, ground: r.ground,
});

// ---------- Matches

type MatchRow = {
  id: string; user_id: string; reign_id: string; mode: MatchMode; secret: Buffer;
  champion_name: string; champion_order: string[]; champion_overs: string[];
  challenger_name: string; team_name: string; challenger_order: string[]; challenger_overs: string[];
  defences_before: number; face: Coin; call: Coin | null; toss_winner: Side | null; batting_first: Side | null;
  every_bowler: boolean; decisions: Decision[]; started_at: Date; played_at: Date | null; due_at: Date | null;
  winner: Side | null; champion_score: string | null; challenger_score: string | null; margin: string | null; log: MatchLog | null;
  outcome: MatchOutcome | null; settled_at: Date | null; shield_until: Date | null;
  champion_keeper: string | null; challenger_keeper: string | null; ground: GroundId | null;
};

/** One number per delivery that only the server can work out. */
export const ballSeed = (secret: Buffer): Seed => (innings, ball) => createHmac("sha256", secret).update(`${innings}:${ball}`).digest().readUInt32LE(0);

function stored(r: MatchRow): StoredMatch {
  return {
    id: r.id, kind: "title", mode: r.mode, opponent: null, startedAt: ms(r.started_at), ground: r.ground,
    champion: { name: r.champion_name, order: r.champion_order, overs: r.champion_overs, keeper: r.champion_keeper },
    challenger: { name: r.challenger_name, order: r.challenger_order, overs: r.challenger_overs, keeper: r.challenger_keeper }, teamName: r.team_name,
    face: r.face, call: r.call, tossWinner: r.toss_winner, battingFirst: r.batting_first,
    seed: ballSeed(r.secret), everyBowler: r.every_bowler, decisions: r.decisions,
    playedAt: r.played_at ? ms(r.played_at) : null, outcome: r.outcome, settledAt: r.settled_at ? ms(r.settled_at) : null,
    shieldUntil: shieldEnd(r.shield_until), defencesBefore: r.defences_before,
  };
}
const logFor = (r: MatchRow, m: StoredMatch) => r.log ?? (m.battingFirst ? playMatch(inputOf(m)) : null);
function show(r: MatchRow): Match {
  const m = stored(r);
  return view(m, logFor(r, m));
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
async function ownMatch(sql: Db, user: User, id: string, lock = false): Promise<MatchRow> {
  const [r] = ID.test(id) ? await sql<MatchRow[]>`select * from matches where id = ${id} and user_id = ${user.id} ${lock ? sql`for update` : sql``}` : [];
  if (!r) throw new GameError("notFound", "This match isn’t in your account.");
  return r;
}

/** Saves a match's progress. Once the result is known it is fixed, along with when it counts if its player doesn't confirm it first. */
async function save(tx: Db, m: StoredMatch, finishedAt: number): Promise<MatchRow> {
  const log = m.battingFirst ? playMatch(inputOf(m)) : null;
  const result = log?.result ?? null;
  const s = result ? scores(log!) : null;
  const due = result ? new Date(Math.max(dueAt(m)!, finishedAt)) : null;
  const [row] = await tx<MatchRow[]>`
    update matches set call = ${m.call}, toss_winner = ${m.tossWinner}, batting_first = ${m.battingFirst}, every_bowler = ${m.everyBowler},
      decisions = ${tx.json(json(m.decisions))}, played_at = ${m.playedAt === null ? null : new Date(m.playedAt)}, due_at = ${due},
      winner = ${result?.winner ?? null}, margin = ${result?.margin ?? null}, champion_score = ${s?.theirs ?? null}, challenger_score = ${s?.mine ?? null},
      log = ${result ? tx.json(json(log)) : null}
    where id = ${m.id} returning *`;
  return row!;
}

async function change(sql: Sql, user: User, id: string, step: (m: StoredMatch, now: number, r: MatchRow) => StoredMatch): Promise<Match> {
  const done = await sql.begin(async (tx) => {
    const r = await ownMatch(tx, user, id, true);
    if (r.winner) return show(r);
    const now = await clock(tx);
    if (now - ms(r.started_at) > ABANDONED) return null;
    const m = stored(r);
    const next = step(m, now, r);
    return show(next === m ? r : await save(tx, next, now));
  });
  if (done) return done;
  // Left too long: it has been played out.
  await settleDue(sql);
  return show(await ownMatch(sql, user, id));
}
async function clock(sql: Db): Promise<number> {
  const [r] = await sql<{ now: Date }[]>`select clock_timestamp() as now`;
  return ms(r!.now);
}

// ---------- Settling title matches

/** Settling is done one at a time, so two winners can never both take the crown. Held until the transaction ends. */
const crownLock = (tx: Db, shared = false) =>
  shared ? tx`select pg_advisory_xact_lock_shared(hashtext(current_schema() || '.crown'))` : tx`select pg_advisory_xact_lock(hashtext(current_schema() || '.crown'))`;

const dueNow = (sql: Db) => sql`outcome is null and (due_at <= now() or (winner is null and started_at < now() - ${ABANDONED / 1000} * interval '1 second'))`;

async function isDue(sql: Db): Promise<boolean> {
  const [r] = await sql<{ due: boolean }[]>`select exists (select 1 from matches where ${dueNow(sql)}) as due`;
  return r!.due;
}
/** Loads something, settling anything that was waiting first. */
async function settled<T>(sql: Sql, load: () => Promise<T>): Promise<T> {
  const [due, data] = await Promise.all([isDue(sql), load()]);
  if (!due) return data;
  await settleDue(sql);
  return load();
}

/** Settles every match whose time has come, in the order they fell due. `seenId` is a finished match its owner has just watched, which counts straight away. */
export async function settleDue(sql: Sql, seenId: string | null = null) {
  await sql.begin(async (tx) => {
    await crownLock(tx);
    let rows: MatchRow[] = await tx<MatchRow[]>`select * from matches where ${dueNow(tx)} for update`;
    rows = await Promise.all(rows.map((r) => (r.winner ? r : save(tx, finished(stored(r)), ms(r.started_at) + ABANDONED))));
    let reign = await currentReign(tx);
    for (const r of rows.sort((a, b) => ms(a.due_at!) - ms(b.due_at!) || a.id.localeCompare(b.id))) reign = await settleOne(tx, r, reign, r.due_at!);
    if (!seenId || rows.some((r) => r.id === seenId)) return;
    const [seen] = await tx<MatchRow[]>`select * from matches where id = ${seenId} and outcome is null and winner is not null for update`;
    if (seen) await settleOne(tx, seen, reign, new Date(await clock(tx)));
  });
}

async function settleOne(tx: Db, m: MatchRow, reign: ReignRow, at: Date): Promise<ReignRow> {
  if (m.reign_id !== reign.id) {
    // Someone else took the title first: the match doesn't count and the attempt comes back.
    await tx`update matches set outcome = 'exhibition', settled_at = ${at} where id = ${m.id}`;
    const { user, now } = await lockUser(tx, m.user_id);
    await changeAttempts(tx, user, 1, now);
    return reign;
  }
  if (m.winner === "champion") {
    await tx`update matches set outcome = 'lost', settled_at = ${at}, defences_before = ${reign.defences} where id = ${m.id}`;
    const [next] = await tx<ReignRow[]>`update reigns set defences = defences + 1 where id = ${reign.id} returning *`;
    return next!;
  }
  const shield = TITLE_RULES.shieldMinutes > 0 ? new Date(ms(at) + TITLE_RULES.shieldMinutes * MIN) : null;
  await tx`update matches set outcome = 'won', settled_at = ${at}, shield_until = ${shield}, defences_before = ${reign.defences} where id = ${m.id}`;
  await tx`update reigns set ended_at = greatest(${at}, started_at) where id = ${reign.id}`;
  // Unless the new champion picks one in time, they defend on a ground picked at random, never the one they won on, with the XI they won with.
  const grounds = GROUND_IDS.filter((g) => g !== m.ground);
  const ground = grounds[randomInt(grounds.length)]!;
  const setup = new Date(ms(at) + TITLE_RULES.groundMinutes * MIN);
  const [next] = await tx<ReignRow[]>`
    insert into reigns (user_id, name, team_name, batting, overs, keeper, started_at, shield_until, ground, won_on, setup_until)
    values (${m.user_id}, ${m.challenger_name}, ${m.team_name}, ${m.challenger_order}, ${m.challenger_overs}, ${m.challenger_keeper}, ${at}, ${shield}, ${ground}, ${m.ground}, ${setup}) returning *`;
  return next!;
}

// ---------- Prices

const PRICE_LIFE = MIN;
const priceCache = new WeakMap<Sql, { at: number; prices: Promise<Record<string, number>> }>();
/** Today's prices of the players who can be picked. */
export function prices(sql: Sql): Promise<Record<string, number>> {
  const hit = priceCache.get(sql);
  if (hit && Date.now() - hit.at < PRICE_LIFE) return hit.prices;
  const load = sql<{ id: string; price_cr: string }[]>`select id, price_cr from players where active`.then((rows) => Object.fromEntries(rows.filter((r) => isPlayer(r.id)).map((r) => [r.id, Number(r.price_cr)])));
  priceCache.set(sql, { at: Date.now(), prices: load });
  load.catch(() => priceCache.delete(sql));
  return load;
}

// ---------- What screens call

export async function getHome(sql: Sql, user: User | null): Promise<HomeState> {
  return settled(sql, async () => {
    const [now, reign, recent, open, me] = await Promise.all([
      clock(sql),
      currentReign(sql),
      sql<MatchRow[]>`select id, challenger_name, champion_name, challenger_score, champion_score, outcome, margin, settled_at from matches where outcome in ('won', 'lost') order by settled_at desc limit 4`,
      user ? sql<{ id: string }[]>`select id from matches where user_id = ${user.id} and outcome is null` : [],
      user ? freshUser(sql, user.id) : null,
    ]);
    return {
      now,
      viewer: me ? { name: me.name } : null,
      viewerIsChampion: me !== null && reign.user_id === me.id,
      champion: championOf(reign, now),
      recent: recent.map((m): Challenge => ({
        id: m.id, challenger: m.challenger_name, champion: m.champion_name, challengerScore: m.challenger_score!, championScore: m.champion_score!,
        outcome: m.outcome === "won" ? "dethroned" : "defended", margin: shortMargin(m.margin!), at: ms(m.settled_at!),
      })),
      attempts: me ? attemptsAt(me, now) : { ...NO_LIMIT, limited: TITLE_RULES.limitAttempts },
      activeMatch: open[0]?.id ?? null,
    };
  });
}
async function freshUser(sql: Db, id: string): Promise<User | null> {
  const [u] = await sql<User[]>`select ${sql.unsafe(USER)} from users where id = ${id}`;
  return u ?? null;
}

const lostXIs = async (sql: Db, user: User) =>
  (await sql<{ xi: string[] }[]>`select challenger_order as xi from matches where user_id = ${user.id} and outcome = 'lost' order by settled_at desc limit ${LOST_XIS}`).map((r) => r.xi);

/** The browser already has the catalogue, so only today's prices are sent. */
export type ServerBuild = Omit<BuildState, "players"> & { prices: Record<string, number>; signedIn: boolean };

export async function getBuild(sql: Sql, user: User | null, vs: string | null): Promise<ServerBuild> {
  if (vs === DEFEND) return defendBuild(sql, user);
  return settled(sql, async () => {
    const title = vs === null;
    const [priced, reign, practice, draft, lost] = await Promise.all([
      prices(sql),
      currentReign(sql),
      title ? null : practiceOpponent(sql, vs),
      title && user ? sql<{ xi: string[]; lineup: Lineup | null }[]>`select xi, lineup from drafts where user_id = ${user.id}` : [],
      title && user ? lostXIs(sql, user) : [],
    ]);
    const opponent = practice ?? opponentOf(reign, null);
    // Practice starts on the opponent's own ground if they were a champion, otherwise on today's title ground.
    const ground = practice?.ground ?? reign.ground;
    return { prices: priced, opponent, ground, draft: draft[0]?.xi ?? [], lineup: draft[0]?.lineup ?? null, lostXIs: lost, signedIn: user !== null };
  });
}

/** A new champion choosing the XI to defend with: no players locked, no losing XIs to change from, and only a few changes from their winning XI. */
async function defendBuild(sql: Sql, user: User | null): Promise<ServerBuild> {
  if (!user) throw new GameError("signIn", "Sign in to prepare your defence.");
  const [now, priced, reign, draft] = await Promise.all([
    clock(sql),
    prices(sql),
    currentReign(sql),
    sql<{ xi: string[]; lineup: Lineup | null; updated_at: Date }[]>`select xi, lineup, updated_at from drafts where user_id = ${user.id}`,
  ]);
  if (reign.user_id !== user.id) throw new GameError("notFound", "Only the champion prepares a defence.");
  if (!setupOf(reign, now)) throw new GameError("tooLate", "Your setup time is over. Your ground and XI are locked in.");
  // A team saved since winning is the one being worked on. Otherwise start from the winning XI.
  const d = draft[0] && ms(draft[0].updated_at) >= ms(reign.started_at) ? draft[0] : { xi: reign.batting, lineup: { order: reign.batting, overs: reign.overs, keeper: reign.keeper } };
  return {
    prices: priced, opponent: { id: DEFEND, name: reign.name, teamName: reign.team_name, xi: [], ground: reign.ground }, ground: reign.ground,
    draft: d.xi, lineup: d.lineup, lostXIs: [], signedIn: true, keep: { from: reign.batting, changes: TITLE_RULES.squadChanges },
  };
}
async function practiceOpponent(sql: Db, id: string): Promise<Opponent> {
  const team = practiceTeams.find((t) => t.id === id);
  if (team) return { id, name: team.name, teamName: team.teamName, xi: team.xi };
  const [r] = await sql<ReignRow[]>`select * from reigns where id = ${id} and ended_at is not null`;
  if (!r) throw new GameError("notFound", "That team isn’t available to practise against.");
  return opponentOf(r, r.id);
}

export async function saveDraft(sql: Sql, user: User, xi: string[], lineup: Lineup | null) {
  await sql`
    insert into drafts (user_id, xi, lineup) values (${user.id}, ${xi}, ${lineup ? sql.json(json(lineup)) : null})
    on conflict (user_id) do update set xi = excluded.xi, lineup = excluded.lineup, updated_at = now()`;
}

export async function startMatch(sql: Sql, user: User, mode: MatchMode, xi: string[], lineup: Lineup | null): Promise<string> {
  if (await isDue(sql)) await settleDue(sql);
  const price = await prices(sql);
  const unknown = xi.filter((id) => !isPlayer(id) || price[id] === undefined);
  if (unknown.length) throw new GameError("illegalTeam", `${unknown.filter(isPlayer).map((id) => playersOf([id])[0]!.name).join(", ") || "A player in your XI"} can’t be picked any more.`);
  return sql.begin(async (tx) => {
    // Nobody can take the title between these checks and the match starting.
    await crownLock(tx, true);
    const reign = await currentReign(tx);
    const { user: me, now } = await lockUser(tx, user.id);
    if (reign.user_id === me.id) throw new GameError("isChampion", "You already hold the crown.");
    const [open] = await tx`select 1 from matches where user_id = ${me.id} and outcome is null`;
    if (open) throw new GameError("matchOpen", "Finish the title match you already started.");
    if (shieldOf(reign, now)) throw new GameError("shield", `${reign.name} just took the crown. Challenges reopen when the shield ends.`);
    if (setupOf(reign, now)) throw new GameError("setup", `${reign.name} is preparing their ground. Challenges open in a few minutes.`);
    if (attemptsAt(me, now).left === 0) throw new GameError("noAttempts", "You have no attempts left.");

    const picked = playersOf(xi).map((p) => ({ ...p, priceCr: price[p.id]! }));
    const issues = teamIssues(picked, { locked: new Set(reign.batting), lostXIs: await lostXIs(tx, me) });
    if (issues.length) throw new GameError("illegalTeam", issues[0]!);
    const plan = reconcile(picked, lineup);
    const planIssues = lineupIssues(picked, plan);
    if (planIssues.length) throw new GameError("illegalTeam", planIssues[0]!);

    await changeAttempts(tx, me, -1, now);
    const [m] = await tx<{ id: string }[]>`
      insert into matches (user_id, reign_id, mode, secret, champion_name, champion_order, champion_overs, champion_keeper, challenger_name, team_name, challenger_order, challenger_overs, challenger_keeper, defences_before, face, started_at, ground)
      values (${me.id}, ${reign.id}, ${mode}, ${randomBytes(32)}, ${reign.name}, ${reign.batting}, ${reign.overs}, ${reign.keeper}, ${me.name}, ${me.team_name ?? teamName(me.name)}, ${plan.order}, ${plan.overs}, ${plan.keeper ?? null},
        ${reign.defences}, ${randomInt(2) ? "heads" : "tails"}, ${new Date(now)}, ${reign.ground})
      returning id`;
    return m!.id;
  });
}
export const teamName = (name: string) => `${name}’s XI`;

/** A player's own match, or anyone's once its result is confirmed, so a shared link opens for friends. */
export const getMatch = (sql: Sql, user: User | null, id: string) =>
  settled(sql, async () => {
    const [r] = ID.test(id) ? await sql<MatchRow[]>`select * from matches where id = ${id}` : [];
    if (!r) throw new GameError("notFound", "There’s no match at this address.");
    if (user && r.user_id === user.id) return show(r);
    if (!r.outcome) throw new GameError("notFound", "This match isn’t finished yet. Its result can be seen here once it’s confirmed.");
    return { ...show(r), mine: false };
  });

export const call = (sql: Sql, user: User, id: string, coin: Coin) => change(sql, user, id, (m, now) => callToss(m, coin, (x, first) => started(x, first, now)));

export const choose = (sql: Sql, user: User, id: string, choice: "bat" | "bowl") => change(sql, user, id, (m, now) => chooseInnings(m, choice, (x, first) => started(x, first, now)));

/** A call that isn't one of those on offer is refused. */
function allowed(p: DecisionPoint | null | undefined, d: Decision): boolean {
  if (!p || p.key !== d.key) return false;
  if (p.kind === "bat") return "intent" in d && p.options.some((o) => o.intent === d.intent);
  if (!("bowler" in d) || !p.bowlers.some((b) => b.id === d.bowler)) return false;
  return d.plan === null ? p.plans.length === 0 : p.plans.some((x) => x.plan === d.plan);
}
export const decide = (sql: Sql, user: User, id: string, d: Decision) =>
  change(sql, user, id, (m, _now, r) => {
    if (m.decisions.some((x) => x.key === d.key)) return m;
    if (m.mode !== "tactical" || !allowed(logFor(r, m)?.pending, d)) throw new GameError("tooLate", "That call isn’t on offer any more.");
    const clean: Decision = "intent" in d ? { key: d.key, intent: d.intent } : { key: d.key, bowler: d.bowler, plan: d.plan };
    return decided(m, clean);
  });

export const setEveryBowler = (sql: Sql, user: User, id: string, on: boolean) =>
  change(sql, user, id, (m) => (m.mode !== "tactical" || !m.battingFirst ? m : everyBowler(m, on)));

export async function settle(sql: Sql, user: User, id: string): Promise<Match> {
  const r = await ownMatch(sql, user, id);
  if (r.outcome) return show(r);
  // The result counts as soon as its player has seen it, along with anything else that was due.
  await settleDue(sql, r.winner ? r.id : null);
  return show(await ownMatch(sql, user, id));
}

async function reignRows(sql: Sql) {
  return sql<(ReignRow & { took_from: string | null; lost_to: string | null; reign_no: number })[]>`
    select *, lag(name) over w as took_from, lead(name) over w as lost_to,
      (row_number() over (partition by coalesce(user_id::text, name) order by number))::int as reign_no
    from reigns window w as (order by number) order by number desc limit ${REIGNS}`;
}
export async function getReigns(sql: Sql): Promise<{ now: number; reigns: Reign[] }> {
  return settled(sql, async () => {
    const [now, rows] = await Promise.all([clock(sql), reignRows(sql)]);
    return {
      now,
      reigns: rows.map((r) => ({
        id: r.id, name: r.name, teamName: r.team_name, xi: playersOf(r.batting), defences: r.defences, strength: r.strength,
        from: ms(r.started_at), to: r.ended_at ? ms(r.ended_at) : null, tookFrom: r.took_from, lostTo: r.lost_to, reignNo: r.reign_no, ground: r.ground,
      })),
    };
  });
}

/** Every title result that counts, oldest first. Exhibitions don't. People go by position, so user ids stay on the server. */
export async function getLeague(sql: Sql, user: User | null): Promise<League> {
  return settled(sql, async () => {
    const [now, rows, reign] = await Promise.all([
      clock(sql),
      sql<{ id: string; challenger: string; champion: string | null; won: boolean; at: Date }[]>`
        select m.id, m.user_id as challenger, r.user_id as champion, m.outcome = 'won' as won, m.settled_at as at
        from matches m join reigns r on r.id = m.reign_id
        where m.outcome in ('won', 'lost') order by m.settled_at, m.id`,
      currentReign(sql),
    ]);
    const ids = [...new Set(rows.flatMap((r) => (r.champion ? [r.challenger, r.champion] : [r.challenger])))];
    const users = ids.length ? await sql<{ id: string; name: string; team_name: string | null }[]>`select id, name, team_name from users where id = any(${ids}::uuid[])` : [];
    const index = new Map(users.map((u, i) => [u.id, i]));
    return {
      now,
      people: users.map((u) => ({ name: u.name, teamName: u.team_name ?? teamName(u.name), you: u.id === user?.id, champion: u.id === reign.user_id })),
      results: rows.map((r) => ({ id: r.id, challenger: index.get(r.challenger)!, champion: r.champion === null ? null : (index.get(r.champion) ?? null), won: r.won, at: ms(r.at) })),
    };
  });
}

const level = (x: number): PracticeTeam["level"] => (x < 33 ? "Easy" : x < 40 ? "Medium" : "Hard");
export async function getPracticeTeams(sql: Sql): Promise<PracticeTeam[]> {
  return settled(sql, async () => {
    const rows = (await reignRows(sql)).filter((r) => r.ended_at !== null).sort((a, b) => a.strength - b.strength);
    return [
      ...practiceTeams.map((t) => ({ id: t.id, name: t.name, teamName: t.teamName, xi: t.xi, level: level(t.strength), defences: null })),
      ...rows.map((r) => ({ ...opponentOf(r, r.id), id: r.id, level: level(r.strength), defences: r.defences })),
    ];
  });
}

/** Title matches only. The browser adds its own practice matches. */
export async function getProfile(sql: Sql, user: User): Promise<Profile> {
  return settled(sql, async () => {
    const [now, me, history, totals, best, reign] = await Promise.all([
      clock(sql),
      freshUser(sql, user.id),
      sql<MatchRow[]>`select id, champion_name, challenger_score, champion_score, margin, outcome, settled_at, challenger_order from matches where user_id = ${user.id} and outcome is not null order by settled_at desc limit ${HISTORY}`,
      sql<{ played: number; won: number }[]>`select count(*)::int as played, (count(*) filter (where outcome = 'won'))::int as won from matches where user_id = ${user.id} and outcome in ('won', 'lost')`,
      sql<{ best: number }[]>`select coalesce(max(defences), 0)::int as best from reigns where user_id = ${user.id}`,
      currentReign(sql),
    ]);
    if (!me) throw new GameError("signIn", "Sign in again to continue.");
    const mine = reign.user_id === me.id;
    const lost = history.find((m) => m.outcome === "lost");
    return {
      now,
      viewer: { name: me.name, teamName: me.team_name },
      titleWins: totals[0]!.won,
      bestReign: best[0]!.best,
      played: totals[0]!.played,
      won: totals[0]!.won,
      history: history.map((m): MatchSummary => ({
        id: m.id, kind: "title", opponent: m.champion_name, myScore: m.challenger_score!, theirScore: m.champion_score!, margin: shortMargin(m.margin!), outcome: m.outcome!, at: ms(m.settled_at!),
      })),
      lastLostXI: lost ? playersOf(lost.challenger_order) : null,
      attempts: attemptsAt(me, now),
      reign: mine ? { defences: reign.defences, since: ms(reign.started_at), protectedUntil: shieldOf(reign, now) } : null,
    };
  });
}

/** The current champion's board changes name too. Past reigns keep the name they were won under. A chosen team name stays. */
export async function rename(sql: Sql, user: User, name: string) {
  await sql.begin(async (tx) => {
    await crownLock(tx);
    const [u] = await tx<{ team_name: string | null }[]>`update users set name = ${name} where id = ${user.id} returning team_name`;
    await tx`update reigns set name = ${name}, team_name = ${u?.team_name ?? teamName(name)} where user_id = ${user.id} and ended_at is null`;
  });
}

/** The name the user's XI plays under from now on, and on the current reign if they hold the crown. Null goes back to "<name>’s XI". */
export async function setTeamName(sql: Sql, user: User, team: string | null) {
  await sql.begin(async (tx) => {
    await crownLock(tx);
    const [u] = await tx<{ name: string }[]>`update users set team_name = ${team} where id = ${user.id} returning name`;
    await tx`update reigns set team_name = ${team ?? teamName(u!.name)} where user_id = ${user.id} and ended_at is null`;
  });
}

/** A new champion in setup. Only they can change it, and only while their time lasts. */
async function inSetup(tx: Db, user: User): Promise<{ reign: ReignRow; now: number; stage: SetupStage }> {
  await crownLock(tx);
  const reign = await currentReign(tx);
  const now = await clock(tx);
  if (reign.user_id !== user.id) throw new GameError("notFound", "Only the champion prepares a defence.");
  const stage = stageOf(reign, now);
  if (!stage) throw new GameError("tooLate", "Your setup time is over. Your ground and XI are locked in.");
  return { reign, now, stage };
}

/** The ground a new champion defends on. Picking it starts the time to change their XI. */
export async function pickGround(sql: Sql, user: User, ground: GroundId) {
  await sql.begin(async (tx) => {
    const { reign, now, stage } = await inSetup(tx, user);
    if (stage !== "ground") throw new GameError("tooLate", `Your ground is already picked: the ${groundOf(reign.ground!).name}.`);
    if (ground === reign.won_on) throw new GameError("badRequest", `You won the crown at the ${groundOf(ground).name}. Defend it somewhere new.`);
    await tx`update reigns set ground = ${ground}, ground_at = ${new Date(now)}, setup_until = ${new Date(now + TITLE_RULES.squadMinutes * MIN)} where id = ${reign.id}`;
  });
}

/** The XI a new champion defends with (null keeps the winning XI), changing only a few players. Ends setup, so challenges open straight away. */
export async function lockDefence(sql: Sql, user: User, xi: string[] | null, lineup: Lineup | null) {
  const price = xi ? await prices(sql) : null;
  await sql.begin(async (tx) => {
    const { reign, now, stage } = await inSetup(tx, user);
    if (stage !== "squad") throw new GameError("badRequest", "Pick your ground first.");
    let plan: Lineup = { order: reign.batting, overs: reign.overs, keeper: reign.keeper };
    if (xi) {
      const unknown = xi.filter((id) => !isPlayer(id) || price![id] === undefined);
      if (unknown.length) throw new GameError("illegalTeam", "A player in your XI can’t be picked any more.");
      const picked = playersOf(xi).map((p) => ({ ...p, priceCr: price![p.id]! }));
      const ctx = { locked: new Set<string>(), lostXIs: [], keep: { from: new Set(reign.batting), changes: TITLE_RULES.squadChanges } };
      // Keeping the winning XI is always allowed, even if prices have moved since.
      const same = new Set(xi).size === reign.batting.length && changesMade(xi, ctx) === 0;
      const issues = same ? [] : teamIssues(picked, ctx);
      if (issues.length) throw new GameError("illegalTeam", issues[0]!);
      plan = reconcile(picked, lineup);
      const planIssues = lineupIssues(picked, plan);
      if (planIssues.length) throw new GameError("illegalTeam", planIssues[0]!);
    }
    await tx`update reigns set batting = ${plan.order}, overs = ${plan.overs}, keeper = ${plan.keeper ?? null}, setup_until = ${new Date(now)} where id = ${reign.id}`;
  });
}

export async function claimAdAttempt(sql: Sql, user: User) {
  await sql.begin(async (tx) => {
    const { user: me, now } = await lockUser(tx, user.id);
    const a = attemptsAt(me, now);
    if (a.adsLeft === 0 || a.left >= MAX_ATTEMPTS) throw new GameError("noAttempts", "No ad attempts available.");
    await changeAttempts(tx, me, 1, now, true);
  });
}
