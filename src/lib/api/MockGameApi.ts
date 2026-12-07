import { playOut } from "@/lib/match/engine";
import { GROUND_IDS, groundOf } from "@/lib/match/grounds";
import { reviewMatch } from "@/lib/match/review";
import { rng } from "@/lib/match/rng";
import { ABANDONED, callToss, chooseInnings, decided, dueAt, everyBowler, finished, inputOf, logOf, scores, shortMargin, started, view, type StoredMatch as Stored } from "@/lib/match/stored";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { ARJUN, ARJUN_HELD, playersOf, practiceTeams, sampleLeague, sampleMatches } from "@/lib/mock/fixtures";
import { autoLineup, lineupIssues, reconcile } from "@/lib/rules/lineup";
import { changesMade, fillXI, teamIssues } from "@/lib/rules/team";
import { MAX_ATTEMPTS, NO_LIMIT, TITLE_RULES } from "@/lib/rules/title";
import { type Attempts, type BuildState, type Challenge, type Champion, type Coin, type Decision, DEFEND, type GroundId, type HomeState, type League, type LeagueResult, type Lineup, type MatchReview, type Match, type MatchMode, type MatchOutcome, type MatchSummary, type Opponent, type PracticeTeam, type Profile, type Reign, type Side, type TeamSheet } from "@/lib/types";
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

type StoredMatch = Stored<number> & { force: Forced };
type Title = { name: string; teamName: string; order: string[]; since: number };

type Saved = {
  scenario: Scenario;
  viewer: string | null;
  /** Set when the user names their XI. */
  teamName?: string | null;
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
  /** The champion's ground, the one they won on, and the end of their setup. Unset: the scenario's own. */
  ground?: GroundId;
  wonOn?: GroundId | null;
  setupUntil?: number | null;
  /** When the champion picked their ground. Until then setup is for picking it. */
  groundAt?: number | null;
  /** The XI this user, as champion, chose to defend with. */
  defence?: Lineup | null;
  /** Defences the champion has made against this user. */
  defended?: number;
  results?: Challenge[];
  matches?: StoredMatch[];
  force?: Forced;
};

const KEY = "cricket-crown-mock";
const MIN = 60_000;
const HOUR = 60 * MIN;
const REGEN = 15 * MIN;
/** For the states to preview, whatever the rules say now. */
const SHIELD = 45 * MIN;
const KEEP_MATCHES = 20;

function preset(scenario: Scenario, now: number): Saved {
  const shielded = scenario === "shield" || scenario === "justWon";
  const setup = scenario === "justWon" ? { setupUntil: now + TITLE_RULES.groundMinutes * MIN, wonOn: "belter" as const, ground: "green" as const, groundAt: null } : {};
  return {
    ...setup,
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

/** The "no attempts" state shows the limit even while the rule is off. */
const limited = (s: Saved) => TITLE_RULES.limitAttempts || s.scenario === "noAttempts";
const attemptsOf = (s: Saved): Attempts => (limited(s) ? { limited: true, left: s.attempts, max: MAX_ATTEMPTS, nextAt: s.nextAt, adsLeft: s.adsLeft } : NO_LIMIT);

const isMine = (s: Saved) => s.scenario === "champion" || s.scenario === "justWon";
const lostXIs = (s: Saved) => s.lostXIs ?? (s.scenario === "lost" ? [championXIs.ravi.map((p) => p.id)] : []);

function championOf(s: Saved, now: number): Champion {
  const protectedUntil = s.shieldUntil !== null && s.shieldUntil > now ? s.shieldUntil : null;
  const setupUntil = s.setupUntil && s.setupUntil > now ? s.setupUntil : null;
  const setup = { setupUntil, setupStage: setupUntil === null ? null : s.groundAt ? ("squad" as const) : ("ground" as const), wonOn: s.wonOn ?? null };
  const xiOf = (order: string[]) => playersOf(s.defence?.order ?? order);
  if (s.title) return { name: s.title.name, teamName: s.title.teamName, xi: xiOf(s.title.order), defences: 0, since: s.title.since, protectedUntil, ground: s.ground ?? "dust", ...setup };
  const fresh = s.shieldUntil !== null;
  if (isMine(s)) {
    const name = s.viewer ?? "Ravi";
    return {
      name, teamName: `${name}’s XI`, xi: xiOf(championXIs.ravi.map((p) => p.id)), defences: fresh ? 0 : 2, since: fresh ? now - MIN : now - 2 * HOUR, protectedUntil,
      ground: s.ground ?? "green", ...setup,
    };
  }
  if (s.scenario === "shield") return { name: "Meera", teamName: "Meera’s XI", xi: championXIs.meera, defences: s.defended ?? 0, since: now - MIN, protectedUntil, ground: "dust", ...setup, wonOn: "belter" };
  return {
    name: ARJUN.name, teamName: ARJUN.teamName, xi: ARJUN.xi, defences: ARJUN_HELD.defences + (s.defended ?? 0), since: now - ARJUN_HELD.hours * HOUR, protectedUntil,
    ground: ARJUN.ground, ...setup, wonOn: null,
  };
}

function opponentOf(s: Saved, vs: string | null, now: number): Opponent {
  const c = championOf(s, now);
  if (vs === null) return { id: null, name: c.name, teamName: c.teamName, xi: c.xi, ground: c.ground };
  if (vs === DEFEND) return { id: DEFEND, name: c.name, teamName: c.teamName, xi: [], ground: c.ground };
  if (vs === ARJUN.id) return { id: vs, name: ARJUN.name, teamName: ARJUN.teamName, xi: ARJUN.xi, ground: ARJUN.ground };
  const r = practiceTeams.find((x) => x.id === vs);
  if (!r) throw new GameError("notFound", "That team isn’t available to practise against.");
  return { id: vs, name: r.name, teamName: r.teamName, xi: r.xi };
}

function sheetFor(s: Saved, vs: string | null, o: Opponent): { champion: TeamSheet; key: string } {
  const own = vs === null && s.title && s.title.order.join() === o.xi.map((p) => p.id).join() ? (s.defence ?? s.lineup) : null;
  return { champion: { name: o.name, ...(own ?? autoLineup(o.xi)) }, key: o.xi.map((p) => p.id).join() };
}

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
    if (!limited(s)) return done("exhibition");
    const attempts = Math.min(MAX_ATTEMPTS, s.attempts + 1);
    return done("exhibition", { attempts, nextAt: attempts === MAX_ATTEMPTS ? null : s.nextAt });
  }
  const { mine, theirs } = scores(log);
  const entry = challenge(m.id, m.challenger.name, m.champion.name, mine, theirs, shortMargin(log.result.margin), now, won ? "dethroned" : "defended");
  const results = [entry, ...(s.results ?? [])].slice(0, 4);
  if (!won) return done("lost", { results, defended: (s.defended ?? 0) + 1, lostXIs: [m.challenger.order, ...lostXIs(s)].slice(0, 10) });
  const shieldUntil = TITLE_RULES.shieldMinutes > 0 ? now + TITLE_RULES.shieldMinutes * MIN : null;
  const grounds = GROUND_IDS.filter((g) => g !== m.ground);
  return done("won", {
    results, scenario: "justWon", shieldUntil, defence: null,
    ground: grounds[Math.floor(Math.random() * grounds.length)], wonOn: m.ground, setupUntil: now + TITLE_RULES.groundMinutes * MIN, groundAt: null,
    title: { name: m.challenger.name, teamName: m.teamName, order: m.challenger.order, since: now },
    lineup: { order: m.challenger.order, overs: m.challenger.overs, keeper: m.challenger.keeper ?? null }, draft: m.challenger.order,
  }, shieldUntil);
}

/** Settles title matches left unwatched too long, and finishes abandoned ones. */
function settleDue(s: Saved, now: number): Saved {
  let next = s;
  for (const m of s.matches ?? []) {
    if (m.outcome) continue;
    let due = m;
    if (now - m.startedAt > ABANDONED) {
      due = finished(m);
      next = { ...next, matches: next.matches!.map((x) => (x.id === m.id ? due : x)) };
    }
    const at = dueAt(due);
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

const sampleCache = new Map<string, StoredMatch>();
/** Sample matches are really played, so their scorecards and replays work. */
function sample(x: (typeof sampleMatches)[number], now: number): StoredMatch {
  const hit = sampleCache.get(x.id);
  if (hit) return hit;
  const o = [...practiceTeams, ARJUN].find((t) => t.id === x.vs)!;
  const mine = fillXI([], catalogue, { locked: new Set(o.xi.map((p) => p.id)), lostXIs: [] }, rng(x.xiSeed))!;
  const at = now - x.hoursAgo * HOUR;
  const m: StoredMatch = {
    id: x.id, kind: x.kind, mode: "full", opponent: o.id, startedAt: at, ground: null, champion: { name: o.name, ...autoLineup(o.xi) }, challenger: { name: "", ...autoLineup(mine) },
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
  private reviews = new Map<string, Promise<MatchReview>>();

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
      attempts: attemptsOf(s),
      activeMatch: s.matches?.find((m) => m.kind === "title" && !m.outcome)?.id ?? null,
    };
  }

  async getBuild(vs: string | null): Promise<BuildState> {
    const s = await this.read();
    const now = Date.now();
    const opponent = opponentOf(s, vs, now);
    if (vs === DEFEND) {
      const c = championOf(s, now);
      if (!isMine(s)) throw new GameError("notFound", "Only the champion prepares a defence.");
      if (!c.setupUntil) throw new GameError("tooLate", "Your setup time is over. Your ground and XI are locked in.");
      const won = c.xi.map((p) => p.id);
      return { players: catalogue, opponent, ground: c.ground, draft: s.draft?.length ? s.draft : won, lostXIs: [], lineup: s.lineup ?? null, keep: { from: won, changes: TITLE_RULES.squadChanges } };
    }
    const title = vs === null;
    return {
      players: catalogue,
      opponent,
      ground: opponent.ground ?? championOf(s, now).ground,
      draft: (title ? s.draft : s.practiceDraft) ?? [],
      lostXIs: title ? lostXIs(s) : [],
      lineup: (title ? s.lineup : s.practiceLineup) ?? null,
    };
  }

  async saveDraft(ids: string[], vs: string | null) {
    this.quiet({ ...load(), [vs === null || vs === DEFEND ? "draft" : "practiceDraft"]: ids });
  }
  async saveLineup(lineup: Lineup, vs: string | null) {
    this.quiet({ ...load(), [vs === null || vs === DEFEND ? "lineup" : "practiceLineup"]: lineup });
  }

  private inSetup(s: Saved, now: number) {
    const c = championOf(s, now);
    if (!isMine(s)) throw new GameError("notFound", "Only the champion prepares a defence.");
    if (!c.setupStage) throw new GameError("tooLate", "Your setup time is over. Your ground and XI are locked in.");
    return c;
  }
  async pickGround(ground: GroundId) {
    const s = await this.read();
    const now = Date.now();
    const c = this.inSetup(s, now);
    if (c.setupStage !== "ground") throw new GameError("tooLate", `Your ground is already picked: the ${groundOf(c.ground!).name}.`);
    if (ground === c.wonOn) throw new GameError("badRequest", `You won the crown at the ${groundOf(ground).name}. Defend it somewhere new.`);
    this.write({ ...s, ground, groundAt: now, setupUntil: now + TITLE_RULES.squadMinutes * MIN });
  }
  async lockDefence(ids: string[] | null, lineup: Lineup | null) {
    const s = await this.read();
    const now = Date.now();
    const c = this.inSetup(s, now);
    if (c.setupStage !== "squad") throw new GameError("badRequest", "Pick your ground first.");
    let defence = s.defence ?? null;
    if (ids) {
      const xi = playersOf(ids);
      const ctx = { locked: new Set<string>(), lostXIs: [], keep: { from: new Set(c.xi.map((p) => p.id)), changes: TITLE_RULES.squadChanges } };
      const issues = changesMade(ids, ctx) === 0 && xi.length === c.xi.length ? [] : teamIssues(xi, ctx);
      if (issues.length) throw new GameError("illegalTeam", issues[0]!);
      defence = reconcile(xi, lineup);
      if (lineupIssues(xi, defence).length) throw new GameError("illegalTeam", lineupIssues(xi, defence)[0]!);
    }
    this.write({ ...s, defence, setupUntil: now });
  }

  async startMatch(vs: string | null, mode: MatchMode, ground: GroundId | null = null): Promise<string> {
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
      if (c.setupUntil) throw new GameError("setup", `${c.name} is preparing their ground. Challenges open in a few minutes.`);
      if (limited(s) && s.attempts === 0) throw new GameError("noAttempts", "You have no attempts left.");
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
      id: `m${now.toString(36)}${(seed % 1296).toString(36)}`, kind: title ? "title" : "practice", mode, opponent: vs, startedAt: now, ground: title ? c.ground : ground,
      champion: sheetFor(s, vs, opponent).champion, challenger: { name: me, ...lineup }, teamName: s.teamName ?? `${me}’s XI`,
      face: seed % 2 ? "heads" : "tails", call: null, tossWinner: null, battingFirst: null,
      seed, force: s.force ?? "any", everyBowler: false, decisions: [],
      playedAt: null, outcome: null, settledAt: null, shieldUntil: null, defencesBefore: title ? c.defences : 0,
    };
    this.write({
      ...s,
      ...(title && limited(s) ? { attempts: s.attempts - 1, nextAt: s.nextAt ?? now + REGEN } : {}),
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
    const ready = started(m, battingFirst, Date.now());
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

  async getReview(id: string): Promise<MatchReview> {
    const m = this.find(await this.read(), id);
    const log = logOf(m);
    if (!log?.result) throw new GameError("notFound", "This match isn’t over.");
    let review = this.reviews.get(id);
    if (!review) {
      let since = Date.now();
      review = reviewMatch(inputOf(m), log, async () => {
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
    return this.update(id, (m) => callToss(m, call, (x, first) => this.begin(x, first)));
  }

  async chooseInnings(id: string, choice: "bat" | "bowl") {
    await this.wait(150);
    return this.update(id, (m) => chooseInnings(m, choice, (x, first) => this.begin(x, first)));
  }

  async decide(id: string, decision: Decision) {
    return this.update(id, (m) => decided(m, decision));
  }

  async setEveryBowler(id: string, on: boolean) {
    return this.update(id, (m) => everyBowler(m, on));
  }

  async settle(id: string) {
    const s = await this.read();
    const m = this.find(s, id);
    if (m.outcome) {
      // Reading the state may just have settled it, so other screens need telling.
      this.listeners.forEach((l) => l());
      return view(m);
    }
    // The result counts as soon as it has been seen.
    if (!logOf(m)?.result) return view(m);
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
    const arjunFrom = now - ARJUN_HELD.hours * HOUR;
    const arjun: Reign = {
      id: ARJUN.id, name: ARJUN.name, teamName: ARJUN.teamName, xi: ARJUN.xi, defences: ARJUN_HELD.defences + (s.defended ?? 0), strength: ARJUN.strength,
      from: arjunFrom, to: arjunTo, tookFrom: null, lostTo: held ? champ.name : null, reignNo: 1, ground: ARJUN.ground,
    };
    const current: Reign[] = held
      ? [{ id: "current", name: champ.name, teamName: champ.teamName, xi: champ.xi, defences: champ.defences, strength: 45, from: champ.since, to: null, tookFrom: ARJUN.name, lostTo: null, reignNo: 1, ground: champ.ground }]
      : [];
    return { now, reigns: [...current, arjun] };
  }

  async getLeague(): Promise<League> {
    const s = await this.read();
    const now = Date.now();
    const champ = championOf(s, now);
    const people: League["people"] = [];
    const named = new Map<string, number>();
    const person = (name: string) => {
      if (!named.has(name)) named.set(name, people.push({ name, teamName: `${name}’s XI`, you: false, champion: name === champ.name && !isMine(s) && !s.title }) - 1);
      return named.get(name)!;
    };
    const results: LeagueResult[] = sampleLeague.map(([challenger, champion, won, hours], i) => ({ id: `league-${i}`, challenger: person(challenger), champion: person(champion), won, at: now - hours * HOUR }));
    if (s.viewer) {
      const me = people.push({ name: s.viewer, teamName: s.teamName ?? `${s.viewer}’s XI`, you: true, champion: isMine(s) || Boolean(s.title) }) - 1;
      const mine = allMatches(s, now).filter((m) => m.kind === "title" && (m.outcome === "won" || m.outcome === "lost"));
      for (const m of mine) results.push({ id: m.id, challenger: me, champion: person(m.champion.name), won: m.outcome === "won", at: m.settledAt ?? m.startedAt });
      // The preview's champion states start with the crown already won, and some defences in the champion state.
      if (isMine(s) && !mine.some((m) => m.outcome === "won")) {
        results.push({ id: "w", challenger: me, champion: person(ARJUN.name), won: true, at: champ.since });
        if (s.shieldUntil === null) results.push({ id: "m2", challenger: person("Sana"), champion: me, won: false, at: now - 40 * MIN }, { id: "m1", challenger: person("Dev"), champion: me, won: false, at: now - 18 * MIN });
      }
    }
    return { now, people, results: results.sort((a, b) => a.at - b.at) };
  }

  async getPracticeTeams(): Promise<PracticeTeam[]> {
    const { reigns } = await this.getReigns();
    const level = (x: number) => (x < 33 ? "Easy" : x < 40 ? "Medium" : "Hard") as PracticeTeam["level"];
    return [
      ...practiceTeams.map((t) => ({ id: t.id, name: t.name, teamName: t.teamName, xi: t.xi, level: level(t.strength), defences: null })),
      ...reigns.filter((r) => r.to !== null).sort((a, b) => a.strength - b.strength).map((r) => ({ id: r.id, name: r.name, teamName: r.teamName, xi: r.xi, level: level(r.strength), defences: r.defences, ground: r.ground })),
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
      viewer: s.viewer ? { name: s.viewer, teamName: s.teamName ?? null } : null,
      titleWins,
      bestReign: mine ? c.defences : 0,
      played: history.filter((h) => h.outcome !== "exhibition").length,
      won: history.filter((h) => h.outcome === "won").length,
      history,
      lastLostXI: s.viewer && lostXIs(s)[0] ? playersOf(lostXIs(s)[0]!) : null,
      attempts: attemptsOf(s),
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
    this.write({ ...s, viewer: displayName, title: s.title ? { ...s.title, name: displayName, teamName: s.teamName ?? `${displayName}’s XI` } : s.title });
  }
  async setTeamName(teamName: string | null) {
    await this.wait();
    const s = load();
    this.write({ ...s, teamName, title: s.title ? { ...s.title, teamName: teamName ?? `${s.viewer}’s XI` } : s.title });
  }
  async signOut() {
    this.write(preset("guest", Date.now()));
  }
  async claimAdAttempt() {
    await this.wait(400);
    const s = load();
    if (!limited(s) || s.adsLeft === 0 || s.attempts >= MAX_ATTEMPTS) throw new Error("No ad attempts available");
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
    this.write({ ...s, scenario: "shield", title: null, shieldUntil: Date.now() + SHIELD, defended: 0, ground: undefined, wonOn: undefined, setupUntil: null, groundAt: null, defence: null });
  }
  /** Preview only: end the shield and refill timers in a few seconds. */
  hurry() {
    const s = load();
    const soon = Date.now() + 5_000;
    this.write({ ...s, shieldUntil: s.shieldUntil && soon, nextAt: s.nextAt && soon, setupUntil: s.setupUntil && soon });
  }

  subscribe(onChange: () => void) {
    this.listeners.add(onChange);
    return () => void this.listeners.delete(onChange);
  }
}

export const mockApi = new MockGameApi();
