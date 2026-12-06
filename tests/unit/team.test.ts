import { describe, expect, test } from "vitest";
import { applyFilters, NO_FILTERS } from "@/components/build/filters";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { availability, changesNeeded, fillXI, searchKey, tally, teamIssues, type RuleContext } from "@/lib/rules/team";
import { rng } from "@/lib/match/rng";
import type { Player } from "@/lib/types";

const make = (id: string, o: Partial<Player> = {}): Player => ({ ...catalogue[0]!, id, name: id, role: "BAT", priceCr: 5, overseas: false, country: "India", keeper: false, bowl: null, bowling: null, bowlPhase: null, partTime: false, position: 4, ...o });
const bowler = (id: string, o: Partial<Player> = {}) => make(id, { role: "BOWL", bowl: 70, bowling: "Off spin", bowlPhase: [70, 70, 70], position: 9, ...o });
const good = () => [make("k", { keeper: true, role: "WK" }), ...[1, 2, 3, 4, 5].map((i) => make(`b${i}`)), ...[1, 2, 3, 4, 5].map((i) => bowler(`w${i}`))];
const ctx = (o: Partial<RuleContext> = {}): RuleContext => ({ locked: new Set(), lostXIs: [], ...o });
const swap = (xi: Player[], i: number, p: Player) => xi.map((x, k) => (k === i ? p : x));

describe("team rules", () => {
  test("a legal XI has no issues", () => expect(teamIssues(good(), ctx())).toEqual([]));
  test("size", () => {
    expect(teamIssues(good().slice(0, 10), ctx())[0]).toBe("Pick 1 more player.");
    expect(teamIssues([...good(), make("x")], ctx())[0]).toBe("Remove 1 player.");
  });
  test("exactly ₹100cr is allowed, ₹100.5cr is not", () => {
    const at = (last: number) => good().map((p, i) => ({ ...p, priceCr: i < 10 ? 9 : last }));
    expect(teamIssues(at(10), ctx())).toEqual([]);
    expect(teamIssues(at(10.5), ctx())).toEqual(["You’re ₹0.5cr over budget."]);
  });
  test("four overseas allowed, five not", () => {
    const os = (n: number) => good().map((p, i) => ({ ...p, overseas: i < n }));
    expect(teamIssues(os(4), ctx())).toEqual([]);
    expect(teamIssues(os(5), ctx())).toEqual(["Remove 1 overseas player. The limit is 4."]);
  });
  test("keeper needed", () => expect(teamIssues(swap(good(), 0, make("z")), ctx())).toEqual(["Add a wicketkeeper."]));
  test("five bowlers needed, all-rounders count", () => {
    expect(teamIssues(swap(good(), 10, make("z")), ctx())).toEqual(["Add 1 more player who can bowl."]);
    expect(teamIssues(swap(good(), 10, bowler("ar", { role: "AR" })), ctx())).toEqual([]);
  });
  test("no overlap with the champion", () => expect(teamIssues(good(), ctx({ locked: new Set(["b1"]) }))).toEqual(["Remove b1: in the champion’s XI."]));
  test("duplicates", () => expect(teamIssues(swap(good(), 1, good()[2]!), ctx())).toContain("A player is picked twice."));
  test("a losing XI needs three changes", () => {
    const lost = good().map((p) => p.id);
    const changed = (n: number) => lost.map((id, i) => (i < n ? `new${i}` : id));
    expect([0, 1, 2, 3, 4].map((n) => changesNeeded(changed(n), [lost]))).toEqual([3, 2, 1, 0, 0]);
    expect(teamIssues(good(), ctx({ lostXIs: [lost] }))).toEqual(["Change 3 more players from your losing XI."]);
    expect(changesNeeded([...lost].reverse(), [lost])).toBe(3);
    expect(changesNeeded(lost, [["q"], lost])).toBe(3);
  });
  test("a new champion changes at most three players from their winning XI", () => {
    const won = good();
    const keep = ctx({ keep: { from: new Set(won.map((p) => p.id)), changes: 3 } });
    const changed = (n: number) => won.map((p, i) => (i >= 1 && i <= n ? make(`n${i}`) : p));
    expect([0, 1, 2, 3].map((n) => teamIssues(changed(n), keep))).toEqual([[], [], [], []]);
    expect(teamIssues(changed(4), keep)).toEqual(["Bring back 1 player from your winning XI. You can change only 3."]);
    // With three changes made and a winner out, only a winner can come back.
    const ten = changed(3).filter((p) => p.id !== "b5");
    expect(availability(make("x"), ten, keep)).toEqual({ state: "blocked", reason: "You’ve made all 3 changes" });
    expect(availability(won[5]!, ten, keep)).toEqual({ state: "open" });
    expect(availability(make("x"), changed(2).slice(0, 10), keep)).toEqual({ state: "open" });
  });
  test("filling a new champion's XI keeps to three changes", () => {
    const won = championXIs.ravi;
    const keep = ctx({ keep: { from: new Set(won.map((p) => p.id)), changes: 3 } });
    for (let s = 0; s < 3; s++) {
      const xi = fillXI(won.slice(0, 7), catalogue, keep, rng(s))!;
      expect(teamIssues(xi, keep)).toEqual([]);
      expect(xi.filter((p) => !keep.keep!.from.has(p.id)).length).toBeLessThanOrEqual(3);
    }
  });
});

describe("availability", () => {
  const xi = good().slice(0, 10);
  test("picked, champion and full", () => {
    expect(availability(xi[0]!, xi, ctx())).toEqual({ state: "picked" });
    expect(availability(make("c"), xi, ctx({ locked: new Set(["c"]) }))).toEqual({ state: "champion" });
    expect(availability(make("n"), good(), ctx())).toEqual({ state: "blocked", reason: "Your XI is full" });
  });
  test("over budget and reserve", () => {
    const rich = xi.map((p) => ({ ...p, priceCr: 9.5 }));
    expect(availability(make("n", { priceCr: 6 }), rich, ctx())).toEqual({ state: "blocked", reason: "₹1.0cr over your budget" });
    expect(availability(make("n", { priceCr: 5 }), rich, ctx())).toEqual({ state: "open" });
    const nine = rich.slice(0, 9).map((p) => ({ ...p, priceCr: 10 }));
    expect(availability(make("n", { priceCr: 8.5 }), nine, ctx())).toEqual({ state: "blocked", reason: "Leaves too little for your other 1 player" });
    expect(availability(make("n", { priceCr: 8 }), nine, ctx())).toEqual({ state: "open" });
  });
  test("overseas", () => expect(availability(make("n", { overseas: true }), xi.map((p, i) => ({ ...p, overseas: i < 4 })), ctx())).toEqual({ state: "blocked", reason: "You already have 4 overseas players" }));
  test("a player that can be added never breaks the budget, over many random builds", () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 200; k++) {
      const t: Player[] = [];
      for (let i = 0; i < 400 && t.length < 11; i++) { const p = catalogue[Math.floor(rnd() * catalogue.length)]!; if (availability(p, t, ctx()).state === "open") t.push(p); }
      expect(tally(t).left).toBeGreaterThanOrEqual(0);
      expect(tally(t).overseas).toBeLessThanOrEqual(4);
    }
  });
});

describe("fill", () => {
  const locked = new Set(championXIs.arjun.map((p) => p.id));
  test.each([1, 2, 3, 4, 5, 6, 7, 8])("always legal and spends well (seed %i)", (s) => {
    let seed = s * 7919;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const xi = fillXI([], catalogue, ctx({ locked }), rnd)!;
    expect(teamIssues(xi, ctx({ locked }))).toEqual([]);
    expect(tally(xi).spent).toBeGreaterThan(90);
    expect(xi.filter((p) => p.bowl !== null && !p.partTime).length).toBeLessThanOrEqual(7);
  });
  test("keeps the players already chosen", () => {
    const rohit = catalogue.find((p) => p.name === "Rohit Sharma")!;
    const xi = fillXI([rohit], catalogue, ctx({ locked }))!;
    expect(xi[0]).toBe(rohit);
    expect(teamIssues(xi, ctx({ locked }))).toEqual([]);
  });
  test("respects the losing-XI rule", () => {
    const lost = championXIs.ravi;
    const c = ctx({ locked, lostXIs: [lost.map((p) => p.id)] });
    const xi = fillXI(lost.slice(0, 8), catalogue, c)!;
    expect(teamIssues(xi, c)).toEqual([]);
  });
});

describe("search and filters", () => {
  const run = (f: object) => applyFilters(catalogue, { ...NO_FILTERS, ...f }, () => true);
  test.each([["morne morkel", "Morné Morkel"], ["KOHLI", "Virat Kohli"], ["de vill", "AB de Villiers"], ["rp singh", "R. P. Singh"]])("%s", (q, name) => {
    expect(run({ query: q }).map((p) => p.name)).toContain(name);
  });
  test("searchKey", () => expect(searchKey("R. P. Singh")).toBe(searchKey("RP Singh")));
  test("filters", () => {
    expect(run({ role: "WK" }).every((p) => p.role === "WK")).toBe(true);
    expect(run({ origin: "overseas" }).every((p) => p.overseas)).toBe(true);
    expect(run({ price: "high" }).every((p) => p.priceCr >= 10)).toBe(true);
    expect(run({ price: "low" }).length + run({ price: "mid" }).length + run({ price: "high" }).length).toBe(catalogue.length);
    expect(run({ bowling: "spin" }).every((p) => /spin/i.test(p.bowling ?? ""))).toBe(true);
    const s = run({ sort: "cheap" });
    expect(s[0]!.priceCr).toBeLessThanOrEqual(s.at(-1)!.priceCr);
    expect(run({ query: "zzzz" })).toEqual([]);
  });
});
