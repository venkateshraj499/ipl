import { reviewMatch } from "@/lib/match/review";
import { callToss, chooseInnings, decided, dueAt, everyBowler, inputOf, logOf, scores, shortMargin, started, view } from "@/lib/match/stored";
import { catalogue } from "@/lib/players";
import { NO_LIMIT } from "@/lib/rules/title";
import { type BuildState, type Coin, type Decision, DEFEND, type GroundId, type HomeState, type League, type Lineup, type MatchReview, type Match, type MatchMode, type MatchSummary, type PracticeTeam, type Profile, type Reign } from "@/lib/types";
import type { ServerBuild } from "@/server/game";
import { GameError, type GameApi, type GameErrorCode } from "./GameApi";
import { loadLocal, newPractice, type PracticeMatch, saveLocal, settlePractice } from "./practice";

const REFUSALS: readonly GameErrorCode[] = ["signIn", "isChampion", "shield", "setup", "noAttempts", "matchOpen", "illegalTeam", "notFound", "tooLate", "badRequest"];

/** How far this device's clock is ahead of the server's. Countdowns run on the device's clock, so times are moved to match. */
let skew = 0;
const onThisClock = <T extends number | null>(at: T): T => (at === null ? at : ((at + skew) as T));

async function rpc<T>(method: string, ...args: unknown[]): Promise<T> {
  const asked = Date.now();
  const res = await fetch("/api/game", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method, args }) });
  const answered = Date.now();
  const body = (await res.json()) as { data: T; now: number } | { code: string; message: string };
  if (res.ok && "data" in body) {
    // Small differences are the network. Only a clock that's clearly wrong is corrected, so countdowns don't jump.
    const ahead = (asked + answered) / 2 - body.now;
    if (Math.abs(ahead - skew) > 1500) skew = Math.abs(ahead) > 1500 ? ahead : 0;
    return body.data;
  }
  const refusal = "code" in body ? REFUSALS.find((c) => c === body.code) : undefined;
  if (refusal) throw new GameError(refusal, (body as { message: string }).message);
  throw new Error("The game server didn’t answer.");
}
async function rpcMatch(method: string, ...args: unknown[]): Promise<Match> {
  const m = await rpc<Match>(method, ...args);
  return { ...m, shieldUntil: onThisClock(m.shieldUntil) };
}

/** A practice opponent: kept in this browser. The title and a champion's defence are kept on the server. */
const practice = (vs: string | null) => vs !== null && vs !== DEFEND;

const SETTLE_TRIES = 8;
const SETTLE_GAP = 1500;

/** Title matches, accounts and the Hall of Fame come from the game server. Practice is played and kept in this browser. */
export class LiveGameApi implements GameApi {
  private listeners = new Set<() => void>();
  private watching = false;
  private viewer: string | null = null;
  private sending: Promise<unknown> = Promise.resolve();
  private queued: Promise<void> | null = null;
  /** Finished matches never change, so each is worked out once. */
  private reviews = new Map<string, Promise<MatchReview>>();

  private notify = () => this.listeners.forEach((l) => l());

  async getHome(): Promise<HomeState> {
    const home = await rpc<HomeState>("getHome");
    this.viewer = home.viewer?.name ?? null;
    return {
      ...home,
      champion: { ...home.champion, protectedUntil: onThisClock(home.champion.protectedUntil), setupUntil: onThisClock(home.champion.setupUntil) },
      attempts: { ...home.attempts, nextAt: onThisClock(home.attempts.nextAt) },
    };
  }

  // ---------- Building

  async getBuild(vs: string | null): Promise<BuildState> {
    await this.saved();
    const { prices, signedIn, ...b } = await rpc<ServerBuild>("getBuild", vs);
    const players = catalogue.flatMap((p) => (prices[p.id] === undefined ? [] : [{ ...p, priceCr: prices[p.id]! }]));
    const local = loadLocal();
    if (practice(vs)) return { ...b, players, draft: local.practiceDraft, lineup: local.practiceLineup };
    if (!signedIn) return { ...b, players, draft: local.draft, lineup: local.lineup };
    // The account's copy wins, so a team can be continued on another device.
    saveLocal({ ...local, draft: b.draft, lineup: b.lineup });
    return { ...b, players };
  }

  async saveDraft(ids: string[], vs: string | null) {
    saveLocal({ ...loadLocal(), [practice(vs) ? "practiceDraft" : "draft"]: ids });
    if (!practice(vs)) await this.push();
  }
  async saveLineup(lineup: Lineup, vs: string | null) {
    saveLocal({ ...loadLocal(), [practice(vs) ? "practiceLineup" : "lineup"]: lineup });
    if (!practice(vs)) await this.push();
  }
  /** Sends the latest draft, one request at a time, skipping any overtaken while waiting. */
  private push(): Promise<void> {
    if (!this.viewer) return Promise.resolve();
    this.queued ??= this.sending.catch(() => {}).then(() => {
      this.queued = null;
      const { draft, lineup } = loadLocal();
      const sent = rpc<void>("saveDraft", draft, lineup);
      this.sending = sent;
      return sent;
    });
    return this.queued;
  }
  private async saved() {
    await this.queued?.catch(() => {});
    await this.sending.catch(() => {});
  }

  // ---------- Matches

  async pickGround(ground: GroundId) {
    await rpc("pickGround", ground);
    this.notify();
  }
  async lockDefence(xi: string[] | null, lineup: Lineup | null) {
    await this.saved();
    await rpc("lockDefence", xi, lineup);
    this.notify();
  }

  async startMatch(vs: string | null, mode: MatchMode, ground: GroundId | null = null): Promise<string> {
    await this.saved();
    const local = loadLocal();
    if (vs === null) {
      const id = await rpc<string>("startMatch", mode, local.draft, local.lineup);
      this.notify();
      return id;
    }
    const m = newPractice(await this.getBuild(vs), vs, mode, this.viewer, ground);
    saveLocal({ ...loadLocal(), matches: [m, ...loadLocal().matches] });
    return m.id;
  }

  private practice(id: string): PracticeMatch | undefined {
    return loadLocal().matches.find((m) => m.id === id);
  }
  private change(id: string, step: (m: PracticeMatch) => PracticeMatch): Match {
    const local = loadLocal();
    const next = step(local.matches.find((m) => m.id === id)!);
    saveLocal({ ...local, matches: local.matches.map((m) => (m.id === id ? next : m)) });
    return view(next);
  }

  async getMatch(id: string): Promise<Match> {
    const m = this.practice(id);
    return m ? view(m) : rpcMatch("getMatch", id);
  }
  async callToss(id: string, call: Coin): Promise<Match> {
    if (!this.practice(id)) return rpcMatch("callToss", id, call);
    return this.change(id, (m) => callToss(m, call, (x, first) => started(x, first, Date.now())));
  }
  async chooseInnings(id: string, choice: "bat" | "bowl"): Promise<Match> {
    if (!this.practice(id)) return rpcMatch("chooseInnings", id, choice);
    return this.change(id, (m) => chooseInnings(m, choice, (x, first) => started(x, first, Date.now())));
  }
  async decide(id: string, decision: Decision): Promise<Match> {
    if (!this.practice(id)) return rpcMatch("decide", id, decision);
    return this.change(id, (m) => decided(m, decision));
  }
  async setEveryBowler(id: string, on: boolean): Promise<Match> {
    if (!this.practice(id)) return rpcMatch("setEveryBowler", id, on);
    return this.change(id, (m) => everyBowler(m, on));
  }
  async settle(id: string): Promise<Match> {
    if (!this.practice(id)) {
      let m = await rpcMatch("settle", id);
      // Asked a moment too early: the server decides when a win counts.
      for (let k = 1; k < SETTLE_TRIES && !m.outcome && m.log?.result; k++) {
        await new Promise((r) => setTimeout(r, SETTLE_GAP));
        m = await rpcMatch("settle", id);
      }
      if (!m.outcome && m.log?.result) throw new Error("Not confirmed yet.");
      if (m.outcome) this.notify();
      return m;
    }
    const m = this.change(id, (x) => (dueAt(x) === null ? x : settlePractice(x, Date.now())));
    if (m.outcome) this.notify();
    return m;
  }

  async getReview(id: string): Promise<MatchReview> {
    const hit = this.reviews.get(id);
    if (hit) return hit;
    const m = await this.getMatch(id);
    if (!m.log?.result) throw new GameError("notFound", "This match isn’t over.");
    let since = Date.now();
    // Only the two teams and the scorecard are used, so any seed will do.
    const input = inputOf({
      ...m, seed: 0, teamName: "", face: "heads", call: m.toss.call, tossWinner: m.toss.winner, battingFirst: m.log.innings[0]!.batting,
      decisions: [], playedAt: m.startedAt, settledAt: null,
    });
    const review = reviewMatch(input, m.log, async () => {
      if (Date.now() - since < 12) return;
      await new Promise((r) => setTimeout(r, 0));
      since = Date.now();
    });
    this.reviews.set(id, review);
    review.catch(() => this.reviews.delete(id));
    return review;
  }

  // ---------- Everything else

  getReigns(): Promise<{ now: number; reigns: Reign[] }> {
    return rpc("getReigns");
  }
  getLeague(): Promise<League> {
    return rpc("getLeague");
  }
  getPracticeTeams(): Promise<PracticeTeam[]> {
    return rpc("getPracticeTeams");
  }

  async getProfile(): Promise<Profile> {
    const server = await rpc<Profile | null>("getProfile");
    this.viewer = server?.viewer?.name ?? null;
    const base: Profile = server ?? {
      now: Date.now(), viewer: null, titleWins: 0, bestReign: 0, played: 0, won: 0, history: [], lastLostXI: null,
      attempts: NO_LIMIT, reign: null,
    };
    const practice = loadLocal().matches.filter((m) => m.outcome).map((m): MatchSummary => {
      const log = logOf(m)!;
      const { mine, theirs } = scores(log);
      return { id: m.id, kind: "practice", opponent: m.champion.name, myScore: mine, theirScore: theirs, margin: shortMargin(log.result!.margin), outcome: m.outcome!, at: m.settledAt ?? m.startedAt };
    });
    return {
      ...base,
      attempts: { ...base.attempts, nextAt: onThisClock(base.attempts.nextAt) },
      reign: base.reign && { ...base.reign, protectedUntil: onThisClock(base.reign.protectedUntil) },
      played: base.played + practice.length,
      won: base.won + practice.filter((m) => m.outcome === "won").length,
      history: [...base.history, ...practice].sort((a, b) => b.at - a.at),
    };
  }

  async signIn(displayName: string) {
    const { draft, lineup } = loadLocal();
    await rpc("signIn", displayName, draft, lineup);
    this.viewer = displayName;
    this.notify();
  }
  async rename(displayName: string) {
    await rpc("rename", displayName);
    this.viewer = displayName;
    this.notify();
  }
  async setTeamName(teamName: string | null) {
    await rpc("setTeamName", teamName);
    this.notify();
  }
  async signOut() {
    await this.saved();
    await rpc("signOut");
    this.viewer = null;
    saveLocal({ ...loadLocal(), draft: [], lineup: null });
    this.notify();
  }
  async claimAdAttempt() {
    await rpc("claimAdAttempt");
    this.notify();
  }

  subscribe(onChange: () => void) {
    this.listeners.add(onChange);
    this.watch();
    return () => void this.listeners.delete(onChange);
  }
  /** Listens for title matches being settled anywhere. Returning to the tab also refreshes. */
  private watch() {
    if (this.watching) return;
    this.watching = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.notify();
    });
    addEventListener("online", this.notify);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    import("@supabase/supabase-js").then(
      ({ createClient }) => {
        const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        client.channel("live").on("postgres_changes", { event: "UPDATE", schema: "public", table: "live" }, this.notify).subscribe();
      },
      () => {
        // Without live updates the app still refreshes when the tab is opened again.
      },
    );
  }
}

export const liveApi = new LiveGameApi();
