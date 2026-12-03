import { describe, expect, it } from "vitest";
import { rng } from "@/lib/match/rng";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { shortNames } from "@/lib/names";
import { applyChoice, autoLineup, autoOvers, bandOf, choiceFor, lineupIssues, MAX_OVERS, oversBowled, reconcile } from "@/lib/rules/lineup";
import { fillXI } from "@/lib/rules/team";

const ravi = championXIs.ravi;
const random = (s: number) => fillXI([], catalogue, { locked: new Set(), lostXIs: [] }, rng(s))!;

describe("auto lineup", () => {
  it("is legal for many different XIs", () => {
    for (let s = 1; s <= 60; s++) {
      const xi = random(s);
      expect(lineupIssues(xi, autoLineup(xi))).toEqual([]);
    }
  });
  it("works with exactly five bowlers", () => {
    const five = [...catalogue.filter((p) => p.bowl === null).slice(0, 6), ...catalogue.filter((p) => p.bowl !== null && !p.partTime).slice(0, 5)];
    expect(lineupIssues(five, autoLineup(five))).toEqual([]);
  });
  it("gives the best death bowler the death overs", () => {
    const o = autoOvers(ravi);
    const best = ravi.filter((p) => p.bowlPhase && !p.partTime).sort((a, b) => b.bowlPhase![2]! - a.bowlPhase![2]!)[0]!;
    expect(o.slice(15).filter((id) => id === best.id).length).toBeGreaterThanOrEqual(2);
  });
  it("puts openers at the top", () => {
    expect(autoLineup(ravi).order.slice(0, 2).sort()).toEqual(ravi.filter((p) => ["Virender Sehwag", "Gautam Gambhir"].includes(p.name)).map((p) => p.id).sort());
    expect([0, 1, 2, 4, 5, 6, 7, 10].map(bandOf)).toEqual(["Opener", "Opener", "Middle", "Middle", "Finisher", "Finisher", "Lower", "Lower"]);
  });
});

describe("lineup rules", () => {
  const l = autoLineup(ravi);
  it("reports each broken rule", () => {
    expect(lineupIssues(ravi, { ...l, order: l.order.slice(1) })).toContain("Your batting order doesn’t match your XI.");
    expect(lineupIssues(ravi, { ...l, order: l.order.with(0, l.order[1]!) })).toContain("Your batting order doesn’t match your XI.");
    expect(lineupIssues(ravi, { ...l, overs: l.overs.with(3, l.overs[2]!) })).toContain("A bowler can’t bowl two overs in a row.");
    expect(lineupIssues(ravi, { ...l, overs: l.overs.slice(1) })).toContain("Choose a bowler for all 20 overs.");
    const keeper = ravi.find((p) => p.bowl === null)!;
    expect(lineupIssues(ravi, { ...l, overs: l.overs.with(0, keeper.id) })).toContain("Choose a bowler for all 20 overs.");
    const [a, b, c] = [...new Set(l.overs)];
    expect(lineupIssues(ravi, { ...l, overs: Array.from({ length: 20 }, (_, i) => [a!, b!, c!][i % 3]!) })).toContain("A bowler can bowl 4 overs at most.");
  });

  it("every offered change keeps the plan legal, and blocked ones say why", () => {
    const r = rng(9);
    for (let s = 1; s <= 12; s++) {
      const xi = random(s);
      const bowlers = xi.filter((p) => p.bowl !== null);
      let overs = autoOvers(xi);
      for (let k = 0; k < 60; k++) {
        const o = Math.floor(r() * 20), id = bowlers[Math.floor(r() * bowlers.length)]!.id;
        const c = choiceFor(overs, o, id);
        if (c.kind === "blocked") expect(c.reason).toMatch(/^Already (bowls over \d+|has 4 overs)$/);
        const next = applyChoice(overs, o, id);
        if (c.kind === "set" || c.kind === "swap") expect(next[o]).toBe(id);
        overs = next;
        expect(lineupIssues(xi, { order: xi.map((p) => p.id), overs })).toEqual([]);
      }
    }
  });

  it("only rearranges overs still to come during a match", () => {
    const overs = autoOvers(ravi);
    for (let o = 6; o < 20; o++) for (const id of new Set(overs)) {
      const next = applyChoice(overs, o, id, o);
      expect(next.slice(0, o)).toEqual(overs.slice(0, o));
      for (const b of new Set(next)) expect(oversBowled(next, b)).toBeLessThanOrEqual(MAX_OVERS);
    }
  });
});

describe("reconcile", () => {
  it("keeps the user's order when players change", () => {
    const saved = autoLineup(ravi);
    const custom = { ...saved, order: [...saved.order].reverse() };
    expect(reconcile(ravi, custom)).toEqual(custom);
    const out = ravi.find((p) => p.name === "Faf du Plessis")!;
    const incoming = catalogue.find((p) => p.name === "Shreyas Iyer")!;
    const xi = [...ravi.filter((p) => p !== out), incoming];
    const next = reconcile(xi, custom);
    expect(next.order.indexOf(incoming.id)).toBe(custom.order.indexOf(out.id));
    expect(next.overs).toEqual(custom.overs);
  });
  it("rebuilds the bowling plan when a bowler leaves", () => {
    const saved = autoLineup(ravi);
    const bumrah = ravi.find((p) => p.name === "Jasprit Bumrah")!;
    const xi = [...ravi.filter((p) => p !== bumrah), catalogue.find((p) => p.name === "Umesh Yadav")!];
    expect(lineupIssues(xi, reconcile(xi, saved))).toEqual([]);
  });
});

describe("scoreboard names", () => {
  it("are short, unique and familiar", () => {
    const n = (...names: string[]) => {
      const ps = names.map((x) => catalogue.find((p) => p.name === x)!);
      const m = shortNames(ps);
      return ps.map((p) => m.get(p.id));
    };
    expect(n("Virat Kohli", "AB de Villiers", "Rohit Sharma", "Ishant Sharma", "Hardik Pandya", "Harbhajan Singh", "KL Rahul", "Jasprit Bumrah", "R. P. Singh", "Shakib Al Hasan")).toEqual(["Kohli", "de Villiers", "Rohit", "Ishant", "Hardik", "Harbhajan", "Rahul", "Bumrah", "R. P. Singh", "Shakib"]);
    for (let s = 1; s <= 60; s++) {
      const xi = [...random(s), ...championXIs.arjun];
      const ps = [...new Map(xi.map((p) => [p.id, p])).values()];
      const m = shortNames(ps);
      expect(new Set(m.values()).size).toBe(ps.length);
    }
  });
});
