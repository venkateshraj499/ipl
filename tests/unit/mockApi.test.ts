import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameError } from "@/lib/api/GameApi";
import { MockGameApi } from "@/lib/api/MockGameApi";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { ARJUN, netsTeam, practiceTeams } from "@/lib/mock/fixtures";
import { lineupIssues, reconcile } from "@/lib/rules/lineup";
import { fillXI, teamIssues } from "@/lib/rules/team";
import { TITLE_RULES } from "@/lib/rules/title";
import { rng } from "@/lib/match/rng";
import { GROUND_IDS } from "@/lib/match/grounds";
import { DEFEND, type Match } from "@/lib/types";

const MIN = 60_000;
const ids = championXIs.ravi.map((p) => p.id);
const store = new Map<string, string>();
let api: MockGameApi;

function saved(change: Record<string, unknown> = {}) {
  store.set("cricket-crown-mock", JSON.stringify({ scenario: "signedIn", viewer: "Ravi", attempts: 4, nextAt: null, adsLeft: 3, shieldUntil: null, draft: ids, ...change }));
}
/** Runs an API call through its pretend network delay. */
async function go<T>(p: Promise<T>): Promise<T> {
  const settled = p.then((v) => ({ v }), (e: unknown) => ({ e }));
  await vi.advanceTimersByTimeAsync(1000);
  const r = await settled;
  if ("e" in r) throw r.e;
  return r.v;
}
const code = (p: Promise<unknown>) => go(p).then(() => "ok", (e: unknown) => (e instanceof GameError ? e.code : String(e)));

async function toPlay(id: string): Promise<Match> {
  const m = await go(api.callToss(id, "heads"));
  return m.stage === "choose" ? go(api.chooseInnings(id, "bowl")) : m;
}
async function title() {
  const id = await go(api.startMatch(null, "full"));
  return toPlay(id);
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 8, 30, 12) });
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  saved();
  api = new MockGameApi();
});
const asShipped = { ...TITLE_RULES };
const limit = () => void (TITLE_RULES.limitAttempts = true);
afterEach(() => {
  Object.assign(TITLE_RULES, asShipped);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("starting a title match", () => {
  it("has no limit", async () => {
    saved({ attempts: 0, nextAt: Date.now() + 10 * MIN });
    await title();
    const h = await go(api.getHome());
    expect(h.attempts).toMatchObject({ limited: false, nextAt: null });
    expect(h.activeMatch).not.toBeNull();
    expect(JSON.parse(store.get("cricket-crown-mock")!).attempts).toBe(0);
  });
  it("uses one attempt and starts the refill clock when they're limited", async () => {
    limit();
    await title();
    const h = await go(api.getHome());
    expect(h.attempts.left).toBe(3);
    expect(h.attempts.nextAt).toBeGreaterThan(Date.now() + 14 * MIN - 5000);
    expect(h.activeMatch).not.toBeNull();
    await vi.advanceTimersByTimeAsync(10 * MIN);
  });
  it.each([
    ["signIn", { scenario: "guest", viewer: null }],
    ["isChampion", { scenario: "champion" }],
    ["shield", { scenario: "shield", shieldUntil: Date.UTC(2026, 8, 30, 12, 30) }],
    ["noAttempts", { attempts: 0, nextAt: Date.UTC(2026, 8, 30, 12, 10) }],
    ["illegalTeam", { draft: ids.slice(0, 10) }],
    ["illegalTeam", { draft: championXIs.arjun.map((p) => p.id) }],
    ["illegalTeam", { lostXIs: [ids] }],
  ])("is refused: %s", async (expected, change) => {
    limit();
    saved(change);
    expect(await code(api.startMatch(null, "full"))).toBe(expected);
    expect(JSON.parse(store.get("cricket-crown-mock")!).attempts).toBe((change as { attempts?: number }).attempts ?? 4);
  });
  it("allows one open title match at a time", async () => {
    await title();
    expect(await code(api.startMatch(null, "full"))).toBe("matchOpen");
  });
});

describe("winning", () => {
  beforeEach(() => saved({ force: "win" }));
  it("takes the crown as soon as the player has seen it", async () => {
    const m = await title();
    expect(m.log!.result!.winner).toBe("challenger");
    const done = await go(api.settle(m.id));
    expect(done.outcome).toBe("won");
    const h = await go(api.getHome());
    expect(h.viewerIsChampion).toBe(true);
    expect(h.champion).toMatchObject({ setupStage: "ground", wonOn: "belter" });
    expect(h.champion.ground).not.toBe("belter");
    expect(h.champion.setupUntil! - Date.now()).toBeGreaterThan(55_000);
    expect(h.champion.name).toBe("Ravi");
    expect(h.champion.defences).toBe(0);
    expect(h.champion.protectedUntil).toBeNull();
    expect(h.recent[0]).toMatchObject({ challenger: "Ravi", champion: "Arjun", outcome: "dethroned" });
    expect((await go(api.getReigns())).reigns[0]).toMatchObject({ id: "current", name: "Ravi", tookFrom: "Arjun" });
    const p = await go(api.getProfile());
    expect(p.titleWins).toBe(1);
    expect(p.history[0]!.outcome).toBe("won");
  });
  it("is confirmed without the player coming back, once they can't still be watching", async () => {
    await title();
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect((await go(api.getHome())).viewerIsChampion).toBe(false);
    await vi.advanceTimersByTimeAsync(11 * MIN);
    expect((await go(api.getHome())).viewerIsChampion).toBe(true);
  });
  it("gives the new champion a ground to pick, then up to 3 players to change", async () => {
    await go(api.settle((await title()).id));
    let c = (await go(api.getHome())).champion;
    expect(await code(api.lockDefence(null, null))).toBe("badRequest");
    expect(await code(api.pickGround("belter"))).toBe("badRequest");
    const ground = GROUND_IDS.find((g) => g !== "belter" && g !== c.ground)!;
    await go(api.pickGround(ground));
    c = (await go(api.getHome())).champion;
    expect(c).toMatchObject({ ground, setupStage: "squad" });
    expect(c.setupUntil! - Date.now()).toBeGreaterThan(115_000);
    expect(await code(api.pickGround(ground))).toBe("tooLate");
    const won = c.xi.map((p) => p.id);
    expect((await go(api.getBuild(DEFEND))).keep).toEqual({ from: won, changes: 3 });
    const four = fillXI(c.xi.slice(0, 7), catalogue, { locked: new Set(won.slice(7)), lostXIs: [] }, rng(5))!.map((p) => p.id);
    expect(await code(api.lockDefence(four, null))).toBe("illegalTeam");
    await go(api.lockDefence(null, null));
    expect((await go(api.getHome())).champion).toMatchObject({ setupStage: null, setupUntil: null, ground });
  });
  it("comes with a shield when there is one", async () => {
    TITLE_RULES.shieldMinutes = 45;
    const m = await title();
    await vi.advanceTimersByTimeAsync(2 * MIN);
    const done = await go(api.settle(m.id));
    expect(done.shieldUntil! - Date.now()).toBeGreaterThan(44 * MIN);
    expect((await go(api.getHome())).champion.protectedUntil).toBe(done.shieldUntil);
  });
  it("doesn't count if someone took the title first, and the attempt comes back", async () => {
    limit();
    const m = await title();
    expect((await go(api.getHome())).attempts.left).toBe(3);
    api.stealTitle();
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect((await go(api.settle(m.id))).outcome).toBe("exhibition");
    const h = await go(api.getHome());
    expect(h.attempts.left).toBe(4);
    expect(h.viewerIsChampion).toBe(false);
    expect(h.champion.name).toBe("Meera");
  });
});

describe("losing", () => {
  beforeEach(() => saved({ force: "lose" }));
  it("counts at once, adds a defence and blocks the same XI", async () => {
    const before = (await go(api.getHome())).champion.defences;
    const m = await title();
    expect((await go(api.settle(m.id))).outcome).toBe("lost");
    const h = await go(api.getHome());
    expect(h.champion.defences).toBe(before + 1);
    expect(h.activeMatch).toBeNull();
    expect(h.recent[0]).toMatchObject({ challenger: "Ravi", outcome: "defended" });
    const b = await go(api.getBuild(null));
    expect(b.lostXIs[0]!.slice().sort()).toEqual(ids.slice().sort());
    expect(await code(api.startMatch(null, "full"))).toBe("illegalTeam");
    // Practice isn't held back by it.
    expect((await go(api.getBuild("nets"))).lostXIs).toEqual([]);
    expect((await go(api.getProfile())).lastLostXI!.map((p) => p.id).sort()).toEqual(ids.slice().sort());
  });
  it("settling twice changes nothing", async () => {
    const m = await title();
    await go(api.settle(m.id));
    const once = store.get("cricket-crown-mock");
    await go(api.settle(m.id));
    expect(JSON.parse(store.get("cricket-crown-mock")!).defended).toBe(JSON.parse(once!).defended);
  });
});

describe("leaving a match", () => {
  it("plays itself out after 15 minutes, even before the toss", async () => {
    const id = await go(api.startMatch(null, "tactical"));
    await vi.advanceTimersByTimeAsync(16 * MIN);
    const m = await go(api.getMatch(id));
    expect(m.log!.result).not.toBeNull();
    expect(m.outcome).not.toBeNull();
    expect((await go(api.getHome())).activeMatch).toBeNull();
  });
  it("never drops an open title match for newer practice matches", async () => {
    saved({ practiceDraft: fillXI([], catalogue, { locked: new Set(netsTeam.xi.map((p) => p.id)), lostXIs: [] }, rng(3))!.map((p) => p.id) });
    const id = await go(api.startMatch(null, "full"));
    for (let i = 0; i < 25; i++) await go(api.startMatch("nets", "full"));
    expect((await go(api.getMatch(id))).id).toBe(id);
  });
});

describe("tactical calls", () => {
  it("keeps the first answer to each call and reaches a result", async () => {
    const id = await go(api.startMatch(null, "tactical"));
    let m = await toPlay(id);
    const first = m.log!.pending!;
    let calls = 0;
    while (m.log!.pending) {
      m = await go(api.decide(id, m.log!.pending.recommended));
      calls++;
    }
    expect(calls).toBeGreaterThanOrEqual(5);
    expect(calls).toBeLessThanOrEqual(12);
    const before = JSON.stringify(m.log);
    m = await go(api.decide(id, { ...first.recommended }));
    expect(JSON.stringify(m.log)).toBe(before);
  });
});

describe("practice", () => {
  it("needs no sign-in, uses no attempt and leaves the title alone", async () => {
    const draft = fillXI([], catalogue, { locked: new Set(netsTeam.xi.map((p) => p.id)), lostXIs: [] }, rng(3))!.map((p) => p.id);
    saved({ scenario: "guest", viewer: null, practiceDraft: draft, force: "win" });
    const m = await toPlay(await go(api.startMatch("nets", "full")));
    expect((await go(api.settle(m.id))).outcome).toBe("won");
    const h = await go(api.getHome());
    expect(JSON.parse(store.get("cricket-crown-mock")!).attempts).toBe(4);
    expect(h.champion.name).toBe("Arjun");
  });
});

describe("profile", () => {
  it("has sample matches whose results match their scorecards", async () => {
    const p = await go(api.getProfile());
    for (const h of p.history) {
      const m = await go(api.getMatch(h.id));
      expect(m.log!.result!.winner === "challenger").toBe(h.outcome === "won");
    }
  });
  it("renames the reigning champion", async () => {
    saved({ force: "win" });
    await go(api.settle((await title()).id));
    await go(api.rename("Venkat"));
    expect((await go(api.getHome())).champion.name).toBe("Venkat");
  });
  it("gives at most 3 ad attempts and never more than 5", async () => {
    limit();
    saved({ attempts: 1, adsLeft: 3, nextAt: Date.now() + 14 * MIN });
    for (let i = 0; i < 3; i++) await go(api.claimAdAttempt());
    expect((await go(api.getHome())).attempts).toMatchObject({ left: 4, adsLeft: 0 });
    expect(await code(api.claimAdAttempt())).not.toBe("ok");
  });
  it("starts fresh when saved data is unreadable", async () => {
    store.set("cricket-crown-mock", "{nope");
    expect((await go(api.getHome())).viewer).toBeNull();
  });
});

describe("the teams the game comes with", () => {
  it("all have legal XIs with a legal default plan", () => {
    for (const t of [...practiceTeams, ARJUN]) {
      expect(teamIssues(t.xi, { locked: new Set(), lostXIs: [] })).toEqual([]);
      expect(lineupIssues(t.xi, reconcile(t.xi, null))).toEqual([]);
    }
  });
  it("are all there to practise against, and none of them has held the crown", async () => {
    saved({});
    const teams = await go(api.getPracticeTeams());
    expect(teams.map((t) => t.id)).toEqual(practiceTeams.map((t) => t.id));
    expect(teams.every((t) => t.defences === null)).toBe(true);
    expect((await go(api.getReigns())).reigns.map((r) => r.name)).toEqual(["Arjun"]);
  });
});

describe("a match summary", () => {
  it.each(["lose", "win", "tie"] as const)("is given for every finished match, worked out once (%s)", async (force) => {
    saved({ force });
    const id = (await title()).id;
    const r = await go(api.getReview(id));
    expect(r.areas).toHaveLength(6);
    expect(r.unspent).toBeGreaterThanOrEqual(0);
    expect(await go(api.getReview(id))).toBe(r);
  });
  it("needs a match that exists", async () => expect(await code(api.getReview("nope"))).toBe("notFound"));
});
