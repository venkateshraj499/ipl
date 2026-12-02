import { playMatch, playOut, type MatchInput } from "@/lib/match/engine";
import { reviewLoss } from "@/lib/match/review";
import { rng } from "@/lib/match/rng";
import { scoreText } from "@/lib/match/summary";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { ARJUN, netsTeam, pastDates, pastReigns, playersOf, sampleMatches } from "@/lib/mock/fixtures";
import { autoLineup, lineupIssues, reconcile } from "@/lib/rules/lineup";
import { fillXI, teamIssues } from "@/lib/rules/team";
import type { BuildState, Challenge, Champion, Coin, Decision, HomeState, Lineup, LossReview, Match, MatchKind, MatchLog, MatchMode, MatchOutcome, MatchSummary, Opponent, PracticeTeam, Profile, Reign, Side, TeamSheet } from "@/lib/types";
import { GameError, type GameApi } from "./GameApi";

export const scenarios = {
  guest: "Guest",
  signedIn: "Signed in",
  shield: "Shield active",
  noAttempts: "No attempts left",
  justWon: "You just won",
  champion: "You are champion",
  lost: "Lost last match",
  error: "Loading fails",
} as const;
export type Scenario = keyof typeof scenarios;

export const forced = { any: "As it comes", win: "You win", lose: "You lose", tie: "Tie, Super Over" } as const;
export type Forced = keyof typeof forced;

type StoredMatch = {
  id: string; kind: MatchKind; mode: MatchMode; opponent: string | null; startedAt: number;
  champion: TeamSheet; challenger: TeamSheet; teamName: string;
  face: Coin; call: Coin | null; tossWinner: Side | null; battingFirst: Side | null;
  seed: number; force: Forced; everyBowler: boolean; decisions: Decision[];
  playedAt: number | null; outcome: MatchOutcome | null; settledAt: number | null; shieldUntil: number | null; defencesBefore: number;
};
type Title = { name: string; teamName: string; order: string[]; since: number };

type Saved = {
  scenario: Scenario;
  viewer: string | null;
  attempts: number;
  nextAt: number | null;
  adsLeft: number;
  shieldUntil: number | null;
  draft?: string[];
  lineup?: Lineup | null;
  practiceDraft?: string[];
  practiceLineup?: Lineup | null;
  lostXIs?: string[][];
  /** Set once this user wins the crown in a match. */
  title?: Title | null;
  /** Defences the champion has made against this user. */
  defended?: number;
  results?: Challenge[];
  matches?: StoredMatch[];
  force?: Forced;
};

const KEY = "cricket-crown-mock";
const MIN = 60_000;
const HOUR = 60 * MIN;
const MAX_ATTEMPTS = 5;
const REGEN = 15 * MIN;
const SHIELD = 45 * MIN;
/** A title result is confirmed this long after the first ball, however fast it was watched. */
const MATCH_WINDOW = 2 * MIN;
/** A match left alone this long plays itself out. */
const ABANDONED = 15 * MIN;
const KEEP_MATCHES = 20;

function preset(scenario: Scenario, now: number): Saved {
  const shielded = scenario === "shield" || scenario === "justWon";
  return {
    scenario,
    viewer: scenario === "guest" ? null : "Ravi",
    attempts: scenario === "noAttempts" ? 0 : scenario === "guest" ? MAX_ATTEMPTS : 4,
    nextAt: scenario === "guest" ? null : now + 12 * MIN + 40_000,
    adsLeft: 3,
    shieldUntil: shielded ? now + SHIELD : null,
    draft: scenario === "lost" ? championXIs.ravi.map((p) => p.id) : [],
  };
}

function challenge(id: string, challenger: string, champion: string, cs: string, hs: string, margin: string, at: number, outcome: Challenge["outcome"] = "defended"): Challenge {
  return { id, challenger, champion, challengerScore: cs, championScore: hs, margin, at, outcome };
}

function load(): Saved {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (s.scenario in scenarios) return settleDue(regen(s, now), now);
    }
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  return preset("guest", now);
}

function store(s: Saved) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

function regen(s: Saved, now: number): Saved {
  let { attempts, nextAt } = s;
  while (nextAt !== null && nextAt <= now && attempts < MAX_ATTEMPTS) {
    attempts += 1;
    nextAt += REGEN;
  }
  if (attempts >= MAX_ATTEMPTS) nextAt = null;
  return { ...s, attempts, nextAt };
}

const isMine = (s: Saved) => s.scenario === "champion" || s.scenario === "justWon";
const lostXIs = (s: Saved) => s.lostXIs ?? (s.scenario === "lost" ? [championXIs.ravi.map((p) => p.id)] : []);

function championOf(s: Saved, now: number): Champion {
  const protectedUntil = s.shieldUntil !== null && s.shieldUntil > now ? s.shieldUntil : null;
  if (s.title) return { name: s.title.name, teamName: s.title.teamName, xi: playersOf(s.title.order), defences: 0, since: s.title.since, protectedUntil };
  const fresh = s.shieldUntil !== null;
  if (isMine(s)) {
    const name = s.viewer ?? "Ravi";
    return { name, teamName: `${name}’s XI`, xi: championXIs.ravi, defences: fresh ? 0 : 2, since: fresh ? now - MIN : now - 2 * HOUR, protectedUntil };
  }
  if (s.scenario === "shield") return { name: "Meera", teamName: "Meera’s XI", xi: championXIs.meera, defences: s.defended ?? 0, since: now - MIN, protectedUntil };
  return { name: ARJUN.name, teamName: ARJUN.teamName, xi: ARJUN.xi, defences: ARJUN.defences + (s.defended ?? 0), since: now - ARJUN.hours * HOUR, protectedUntil };
}

function opponentOf(s: Saved, vs: string | null, now: number): Opponent {
  if (vs === null) {
    const c = championOf(s, now);
    return { id: null, name: c.name, teamName: c.teamName, xi: c.xi };
  }
  const r = [netsTeam, ...pastReigns, { ...ARJUN, id: "arjun" }].find((x) => x.id === vs);
  if (!r) throw new GameError("notFound", "That team isn’t available to practise against.");
  return { id: vs, name: r.name, teamName: r.teamName, xi: r.xi };
}

function sheetFor(s: Saved, vs: string | null, o: Opponent): { champion: TeamSheet; key: string } {
  const own = vs === null && s.title && s.title.order.join() === o.xi.map((p) => p.id).join() ? s.lineup : null;
  return { champion: { name: o.name, ...(own ?? autoLineup(o.xi)) }, key: o.xi.map((p) => p.id).join() };
}

const playersIn = (m: StoredMatch) => playersOf([...m.champion.order, ...m.challenger.order]);

function inputOf(m: StoredMatch): MatchInput {
  return {
    seed: m.seed, champion: m.champion, challenger: m.challenger, battingFirst: m.battingFirst!, players: playersIn(m),
    tactics: m.mode === "tactical" ? { decisions: m.decisions, everyBowler: m.everyBowler } : null,
  };
}
const logOf = (m: StoredMatch): MatchLog | null => (m.battingFirst ? playMatch(inputOf(m)) : null);
const settlesAt = (m: StoredMatch) => (m.playedAt === null ? null : m.kind === "title" ? m.playedAt + MATCH_WINDOW : m.playedAt);

function scores(log: MatchLog) {
  const total = (side: Side) => scoreText(log.innings.find((i) => i.batting === side)!.score);
  return { mine: total("challenger"), theirs: total("champion") };
}

const shortMargin = (m: string) => m.replace(/ (with|off) .*$/, "");

/** Records a finished match's result. Returns the state unchanged if it isn't finished. */
function settleMatch(s: Saved, m: StoredMatch, now: number): Saved {
  const log = logOf(m);
  if (m.outcome || !log?.result) return s;
  const won = log.result.winner === "challenger";
  const done = (outcome: MatchOutcome, extra: Partial<Saved> = {}, shieldUntil: number | null = null): Saved => ({
    ...s, ...extra, matches: s.matches!.map((x) => (x.id === m.id ? { ...m, outcome, settledAt: now, shieldUntil } : x)),
  });
  if (m.kind === "practice") return done(won ? "won" : "lost");

  const champ = championOf(s, now);
  if (champ.xi.map((p) => p.id).sort().join() !== [...m.champion.order].sort().join() || isMine(s)) {
    // Someone else took the title first: the match doesn't count and the attempt comes back.
    const attempts = Math.min(MAX_ATTEMPTS, s.attempts + 1);
    return done("exhibition", { attempts, nextAt: attempts === MAX_ATTEMPTS ? null : s.nextAt });
  }
  const { mine, theirs } = scores(log);
  const entry = challenge(m.id, m.challenger.name, m.champion.name, mine, theirs, shortMargin(log.result.margin), now, won ? "dethroned" : "defended");
  const results = [entry, ...(s.results ?? [])].slice(0, 4);
  if (!won) return done("lost", { results, defended: (s.defended ?? 0) + 1, lostXIs: [m.challenger.order, ...lostXIs(s)].slice(0, 10) });
  return done("won", {
    results, scenario: "justWon", shieldUntil: now + SHIELD,
    title: { name: m.challenger.name, teamName: m.teamName, order: m.challenger.order, since: now },
    lineup: { order: m.challenger.order, overs: m.challenger.overs }, draft: m.challenger.order,
  }, now + SHIELD);
}

/** Settles title matches whose window has passed, and finishes abandoned ones. */
function settleDue(s: Saved, now: number): Saved {
  let next = s;
  for (const m of s.matches ?? []) {
    if (m.outcome) continue;
    let due = m;
    if (now - m.startedAt > ABANDONED) {
      const ready = m.battingFirst ? m : { ...m, call: m.call ?? m.face, tossWinner: m.tossWinner ?? "challenger", battingFirst: "challenger" as const, playedAt: m.startedAt };
      due = { ...ready, decisions: playOut(inputOf(ready)).tactics?.decisions ?? [] };
      next = { ...next, matches: next.matches!.map((x) => (x.id === m.id ? due : x)) };
    }
    const at = settlesAt(due);
    if (at !== null && at <= now && (due.kind === "title" || due !== m)) next = settleMatch(next, due, now);
  }
  if (next !== s) {
    try {
      store(next);
    } catch {
      // Storage blocked: settled again on the next read.
    }
  }
  return next;
}

function view(m: StoredMatch): Match {
  return {
    id: m.id, kind: m.kind, mode: m.mode, champion: m.champion, challenger: m.challenger, players: playersIn(m), startedAt: m.startedAt, opponent: m.opponent,
    stage: m.call === null ? "call" : m.battingFirst === null ? "choose" : "play",
    toss: {
      call: m.call, face: m.call === null ? null : m.face, winner: m.tossWinner,
      choice: m.battingFirst === null ? null : m.battingFirst === m.tossWinner ? "bat" : "bowl",
    },
    everyBowler: m.everyBowler, log: logOf(m), settlesAt: settlesAt(m), outcome: m.outcome, shieldUntil: m.shieldUntil, defencesBefore: m.defencesBefore,
  };
}

const sampleCache = new Map<string, StoredMatch>();
/** Sample matches are really played, so their scorecards and replays work. */
function sample(x: (typeof sampleMatches)[number], now: number): StoredMatch {
  const hit = sampleCache.get(x.id);
  if (hit) return hit;
  const o = x.vs === "nets" ? netsTeam : pastReigns.find((r) => r.id === x.vs)!;
  const mine = fillXI([], catalogue, { locked: new Set(o.xi.map((p) => p.id)), lostXIs: [] }, rng(x.xiSeed))!;
  const at = now - x.hoursAgo * HOUR;
  const m: StoredMatch = {
    id: x.id, kind: x.kind, mode: "full", opponent: o.id, startedAt: at, champion: { name: o.name, ...autoLineup(o.xi) }, challenger: { name: "", ...autoLineup(mine) },
    teamName: "", face: "heads", call: "heads", tossWinner: "challenger", battingFirst: x.xiSeed % 2 ? "challenger" : "champion", seed: x.xiSeed, force: "any",
    everyBowler: false, decisions: [], playedAt: at, outcome: x.result, settledAt: at, shieldUntil: null, defencesBefore: x.kind === "title" ? 5 : 0,
  };
  while ((logOf(m)!.result!.winner === "challenger") !== (x.result === "won")) m.seed++;
  sampleCache.set(x.id, m);
  return m;
}
const samples = (viewer: string, now: number) => sampleMatches.map((x) => {
  const m = sample(x, now);
  return { ...m, teamName: `${viewer}’s XI`, challenger: { ...m.challenger, name: viewer } };
});
const allMatches = (s: Saved, now: number) => [...(s.matches ?? []), ...(s.viewer ? samples(s.viewer, now) : [])];

export class MockGameApi implements GameApi {
  private listeners = new Set<() => void>();
  /** Finished matches never change, so each is worked out once. */
  private reviews = new Map<string, Promise<LossReview>>();

  private write(s: Saved) {
    try {
      store(s);
    } catch {
      // Storage blocked: the change lasts until reload only for subscribers.
    }
    this.listeners.forEach((l) => l());
  }
  /** Saves without telling other screens, for changes only the current one shows. */
  private quiet(s: Saved) {
    try {
      store(s);
    } catch {
      throw new Error("Not saved");
    }
  }
  private wait(ms = 250) {
    return new Promise((r) => setTimeout(r, ms));
  }
  private async read(): Promise<Saved> {
    await this.wait();
    const s = load();
    if (s.scenario === "error") throw new Error("Mock failure");
    return s;
  }

  async getHome(): Promise<HomeState> {
    const s = await this.read();
    const now = Date.now();
    const mine = isMine(s);
    const champion = championOf(s, now);
    const fresh = s.shieldUntil !== null && !s.title;
    const arjunDefended = [
      challenge("a1", s.scenario === "shield" ? "Dev" : "Kiran", "Arjun", "172/8", "186/5", "14 runs", now - 6 * MIN),
      challenge("a2", "Sana", "Arjun", "164/7", "165/4", "6 wickets", now - 22 * MIN),
      challenge("a3", "Dev", "Arjun", "149", "191/6", "42 runs", now - 51 * MIN),
      challenge("a4", "Priya", "Arjun", "178/6", "179/7", "3 wickets", now - 2 * HOUR),
    ];
    const win = challenge("w", champion.name, "Arjun", "186/5", "172/8", "14 runs", now - 1 * MIN, "dethroned");
    const base = s.title
      ? arjunDefended
      : fresh
        ? [win, ...arjunDefended.slice(0, 3)]
        : mine
          ? [
              challenge("m1", "Dev", champion.name, "158/9", "160/5", "5 wickets", now - 18 * MIN),
              challenge("m2", "Sana", champion.name, "143", "177/6", "34 runs", now - 40 * MIN),
              { ...win, at: now - 2 * HOUR },
            ]
          : arjunDefended;
    return {
      now,
      viewer: s.viewer ? { name: s.viewer } : null,
      viewerIsChampion: mine,
      champion,
      recent: [...(s.results ?? []), ...base].slice(0, 4),
      attempts: { left: s.attempts, max: MAX_ATTEMPTS, nextAt: s.nextAt, adsLeft: s.adsLeft },
      activeMatch: s.matches?.find((m) => m.kind === "title" && !m.outcome)?.id ?? null,
    };
  }

  async getBuild(vs: string | null): Promise<BuildState> {
    const s = await this.read();
    return {
      players: catalogue,
      opponent: opponentOf(s, vs, Date.now()),
      draft: (vs === null ? s.draft : s.practiceDraft) ?? [],
      lostXIs: vs === null ? lostXIs(s) : [],
      lineup: (vs === null ? s.lineup : s.practiceLineup) ?? null,
    };
  }

  async saveDraft(ids: string[], vs: string | null) {
    this.quiet({ ...load(), [vs === null ? "draft" : "practiceDraft"]: ids });
  }
  async saveLineup(lineup: Lineup, vs: string | null) {
    this.quiet({ ...load(), [vs === null ? "lineup" : "practiceLineup"]: lineup });
  }

  async startMatch(vs: string | null, mode: MatchMode): Promise<string> {
    const s = await this.read();
    const now = Date.now();
    const title = vs === null;
    const c = championOf(s, now);
    if (title) {
      if (!s.viewer) throw new GameError("signIn", "Sign in to play for the crown.");
      if (isMine(s)) throw new GameError("isChampion", "You already hold the crown.");
      const open = s.matches?.find((m) => m.kind === "title" && !m.outcome);
      if (open) throw new GameError("matchOpen", "Finish the title match you already started.");
      if (c.protectedUntil) throw new GameError("shield", `${c.name} just took the crown. Challenges reopen when the shield ends.`);
      if (s.attempts === 0) throw new GameError("noAttempts", "You have no attempts left.");
    }
    const opponent = opponentOf(s, vs, now);
    const xi = playersOf((title ? s.draft : s.practiceDraft) ?? []);
    const issues = teamIssues(xi, { locked: new Set(opponent.xi.map((p) => p.id)), lostXIs: title ? lostXIs(s) : [] });
    if (issues.length) throw new GameError("illegalTeam", issues[0]!);
    const lineup = reconcile(xi, (title ? s.lineup : s.practiceLineup) ?? null);
    if (lineupIssues(xi, lineup).length) throw new GameError("illegalTeam", lineupIssues(xi, lineup)[0]!);

    const me = s.viewer ?? "You";
    const seed = Math.floor(Math.random() * 2 ** 31);
    const m: StoredMatch = {
      id: `m${now.toString(36)}${(seed % 1296).toString(36)}`, kind: title ? "title" : "practice", mode, opponent: vs, startedAt: now,
      champion: sheetFor(s, vs, opponent).champion, challenger: { name: me, ...lineup }, teamName: `${me}’s XI`,
      face: seed % 2 ? "heads" : "tails", call: null, tossWinner: null, battingFirst: null,
      seed, force: s.force ?? "any", everyBowler: false, decisions: [],
      playedAt: null, outcome: null, settledAt: null, shieldUntil: null, defencesBefore: title ? c.defences : 0,
    };
    this.write({
      ...s,
      ...(title ? { attempts: s.attempts - 1, nextAt: s.nextAt ?? now + REGEN } : {}),
      matches: [m, ...(s.matches ?? []).filter((x, i) => i < KEEP_MATCHES - 1 || (x.kind === "title" && !x.outcome))],
    });
    return m.id;
  }

  private find(s: Saved, id: string): StoredMatch {
    const m = allMatches(s, Date.now()).find((x) => x.id === id);
    if (!m) throw new GameError("notFound", "This match isn’t on this device.");
    return m;
  }
  private update(id: string, change: (m: StoredMatch) => StoredMatch): Match {
    const s = load();
    const next = change(this.find(s, id));
    this.quiet({ ...s, matches: (s.matches ?? []).map((m) => (m.id === id ? next : m)) });
    return view(next);
  }

  async getMatch(id: string) {
    const s = await this.read();
    return view(this.find(s, id));
  }

  private begin(m: StoredMatch, battingFirst: Side): StoredMatch {
    const ready = { ...m, battingFirst, playedAt: Date.now() };
    if (m.force === "any") return ready;
    // Preview only: find a seed that gives the result asked for.
    for (let k = 0; k < 20_000; k++) {
      const seed = (m.seed + k * 7919) >>> 0;
      const { log } = playOut(inputOf({ ...ready, seed }));
      const tied = log.innings.length > 2;
      const won = log.result!.winner === "challenger";
      if (m.force === "tie" ? tied : !tied && won === (m.force === "win")) return { ...ready, seed };
    }
    return ready;
  }

  async getReview(id: string): Promise<LossReview> {
    const m = this.find(await this.read(), id);
    const log = logOf(m);
    if (log?.result?.winner !== "champion") throw new GameError("notFound", "There’s nothing to review in this match.");
    let review = this.reviews.get(id);
    if (!review) {
      let since = Date.now();
      review = reviewLoss(inputOf(m), log, async () => {
        if (Date.now() - since < 12) return;
        await this.wait(0);
        since = Date.now();
      });
      this.reviews.set(id, review);
      review.catch(() => this.reviews.delete(id));
    }
    return review;
  }

  async callToss(id: string, call: Coin) {
    await this.wait(150);
    return this.update(id, (m) => {
      if (m.call) return m;
      const tossWinner: Side = call === m.face ? "challenger" : "champion";
      const called = { ...m, call, tossWinner };
      // Chasing is slightly the more common choice in T20.
      return tossWinner === "champion" ? this.begin(called, rng(m.seed)() < 0.4 ? "champion" : "challenger") : called;
    });
  }

  async chooseInnings(id: string, choice: "bat" | "bowl") {
    await this.wait(150);
    return this.update(id, (m) => (m.tossWinner !== "challenger" || m.battingFirst ? m : this.begin(m, choice === "bat" ? "challenger" : "champion")));
  }

  async decide(id: string, decision: Decision) {
    return this.update(id, (m) => (m.decisions.some((d) => d.key === decision.key) ? m : { ...m, decisions: [...m.decisions, decision] }));
  }

  async setEveryBowler(id: string, on: boolean) {
    return this.update(id, (m) => {
      if (m.everyBowler === on) return m;
      if (on) return this.backfill({ ...m, everyBowler: true });
      return { ...m, everyBowler: false };
    });
  }
  /** Overs already bowled keep their bowler when the user starts picking every one. */
  private backfill(m: StoredMatch): StoredMatch {
    const before = playMatch(inputOf({ ...m, everyBowler: false }));
    let decisions = m.decisions;
    for (let guard = 0; guard < 60; guard++) {
      const { pending } = playMatch(inputOf({ ...m, decisions }));
      if (!pending) break;
      const reached = before.innings[pending.innings]?.balls.some((b) => b.over >= pending.over);
      if (!reached) break;
      decisions = [...decisions, pending.recommended];
    }
    return { ...m, decisions };
  }

  async settle(id: string) {
    const s = await this.read();
    const m = this.find(s, id);
    if (m.outcome) {
      // Reading the state may just have settled it, so other screens need telling.
      this.listeners.forEach((l) => l());
      return view(m);
    }
    const at = settlesAt(m);
    const result = logOf(m)?.result;
    if (at === null || !result) return view(m);
    // Only a win has to wait: a loss can't change who holds the title.
    if (result.winner === "challenger" && at > Date.now()) return view(m);
    const next = settleMatch(s, m, Date.now());
    this.write(next);
    return view(this.find(next, id));
  }

  async getReigns() {
    const s = await this.read();
    const now = Date.now();
    const champ = championOf(s, now);
    const held = s.title || isMine(s) || s.scenario === "shield";
    const arjunTo = held ? champ.since : null;
    const arjunFrom = now - ARJUN.hours * HOUR;
    const dates = new Map(pastDates(arjunFrom).map((d) => [d.id, d]));
    const past: Reign[] = pastReigns.map((r, i) => ({
      id: r.id, name: r.name, teamName: r.teamName, xi: r.xi, defences: r.defences, strength: r.strength,
      from: dates.get(r.id)!.from, to: dates.get(r.id)!.to, tookFrom: pastReigns[i - 1]?.name ?? null, lostTo: pastReigns[i + 1]?.name ?? ARJUN.name,
    }));
    const arjun: Reign = {
      id: "arjun", name: ARJUN.name, teamName: ARJUN.teamName, xi: ARJUN.xi, defences: ARJUN.defences + (s.defended ?? 0), strength: ARJUN.strength,
      from: arjunFrom, to: arjunTo, tookFrom: pastReigns.at(-1)!.name, lostTo: held ? champ.name : null,
    };
    const current: Reign[] = held ? [{ id: "current", name: champ.name, teamName: champ.teamName, xi: champ.xi, defences: champ.defences, strength: 45, from: champ.since, to: null, tookFrom: ARJUN.name, lostTo: null }] : [];
    return { now, reigns: [...current, arjun, ...past.reverse()] };
  }

  async getPracticeTeams(): Promise<PracticeTeam[]> {
    const { reigns } = await this.getReigns();
    const level = (x: number) => (x < 30 ? "Easy" : x < 46 ? "Medium" : "Hard") as PracticeTeam["level"];
    return [
      { id: netsTeam.id, name: netsTeam.name, teamName: netsTeam.teamName, xi: netsTeam.xi, level: level(netsTeam.strength), defences: null },
      ...reigns.filter((r) => r.to !== null).sort((a, b) => a.strength - b.strength).map((r) => ({ id: r.id, name: r.name, teamName: r.teamName, xi: r.xi, level: level(r.strength), defences: r.defences })),
    ];
  }

  async getProfile(): Promise<Profile> {
    const s = await this.read();
    const now = Date.now();
    const done = allMatches(s, now).filter((m) => m.outcome);
    const history: MatchSummary[] = done.map((m) => {
      const log = logOf(m)!;
      const { mine, theirs } = scores(log);
      return { id: m.id, kind: m.kind, opponent: m.champion.name, myScore: mine, theirScore: theirs, margin: shortMargin(log.result!.margin), outcome: m.outcome!, at: m.settledAt ?? m.startedAt };
    });
    const mine = isMine(s);
    const c = championOf(s, now);
    const wonHere = done.filter((m) => m.kind === "title" && m.outcome === "won").length;
    const titleWins = s.viewer ? Math.max(wonHere, mine ? 1 : 0) : 0;
    return {
      now,
      viewer: s.viewer ? { name: s.viewer } : null,
      titleWins,
      bestReign: mine ? c.defences : 0,
      played: history.length,
      won: history.filter((h) => h.outcome === "won").length,
      history,
      lastLostXI: s.viewer && lostXIs(s)[0] ? playersOf(lostXIs(s)[0]!) : null,
      attempts: { left: s.attempts, max: MAX_ATTEMPTS, nextAt: s.nextAt, adsLeft: s.adsLeft },
      reign: mine ? { defences: c.defences, since: c.since, protectedUntil: c.protectedUntil } : null,
    };
  }

  async signIn(displayName: string) {
    await this.wait(400);
    const s = load();
    this.write({ ...s, viewer: displayName, scenario: s.scenario === "guest" ? "signedIn" : s.scenario });
  }
  async rename(displayName: string) {
    await this.wait();
    const s = load();
    this.write({ ...s, viewer: displayName, title: s.title ? { ...s.title, name: displayName, teamName: `${displayName}’s XI` } : s.title });
  }
  async signOut() {
    this.write(preset("guest", Date.now()));
  }
  async claimAdAttempt() {
    await this.wait(400);
    const s = load();
    if (s.adsLeft === 0 || s.attempts >= MAX_ATTEMPTS) throw new Error("No ad attempts available");
    this.write({ ...s, attempts: s.attempts + 1, adsLeft: s.adsLeft - 1 });
  }

  /** Preview only. */
  setScenario(scenario: Scenario) {
    const s = load();
    const keep = scenario === "lost" ? {} : { draft: s.draft };
    this.write({ ...preset(scenario, Date.now()), ...keep, force: s.force });
  }
  /** Preview only: what the next match's result should be. */
  setForce(force: Forced) {
    this.write({ ...load(), force });
  }
  getForce(): Forced {
    return load().force ?? "any";
  }
  /** Preview only: another player takes the title, keeping everything else. */
  stealTitle() {
    const s = load();
    this.write({ ...s, scenario: "shield", title: null, shieldUntil: Date.now() + SHIELD, defended: 0 });
  }
  /** Preview only: end the shield and refill timers in a few seconds. */
  hurry() {
    const s = load();
    const soon = Date.now() + 5_000;
    this.write({ ...s, shieldUntil: s.shieldUntil && soon, nextAt: s.nextAt && soon });
  }

  subscribe(onChange: () => void) {
    this.listeners.add(onChange);
    return () => void this.listeners.delete(onChange);
  }
}

export const mockApi = new MockGameApi();
