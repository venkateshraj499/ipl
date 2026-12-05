import { describe, expect, it } from "vitest";
import { rng } from "@/lib/match/rng";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { shortNames } from "@/lib/names";
import { applyChoice, autoLineup, autoOvers, bandOf, choiceFor, defaultKeeper, isPace, keeperOf, lineupIssues, MAX_OVERS, oversBowled, reconcile } from "@/lib/rules/lineup";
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
  it("gives the new ball to the best seamer, and a seamer bowls over 2 when there is one", () => {
    for (let s = 1; s <= 200; s++) {
      const xi = random(s);
      const o = autoOvers(xi);
      expect(lineupIssues(xi, { order: xi.map((p) => p.id), overs: o })).toEqual([]);
      const seamers = xi.filter((p) => p.bowlPhase && isPace(p)).sort((a, b) => b.bowl! - a.bowl!);
      if (seamers.length) expect(xi.find((p) => p.id === o[0])!.bowl).toBe(seamers[0]!.bowl);
      const rest = xi.filter((p) => p.bowlPhase && p.id !== o[0]).sort((a, b) => b.bowlPhase![0]! - a.bowlPhase![0]!);
      if (rest.some((p) => isPace(p) && p.bowlPhase![0]! >= rest[0]!.bowlPhase![0]! - 12)) expect(isPace(xi.find((p) => p.id === o[1])!)).toBe(true);
      // The best bowler gets the new ball or at least one powerplay over.
      const best = xi.filter((p) => p.bowlPhase).sort((a, b) => b.bowl! - a.bowl!)[0]!;
      expect(o.slice(0, 6)).toContain(best.id);
    }
  }, 30_000);
  it("Bumrah always bowls the first over", () => {
    const bumrah = catalogue.find((p) => p.name === "Jasprit Bumrah")!;
    for (let s = 1; s <= 100; s++) {
      const xi = fillXI([bumrah], catalogue, { locked: new Set(), lostXIs: [] }, rng(s))!;
      const o = autoOvers(xi);
      expect(o[0]).toBe(bumrah.id);
      expect(o.slice(15)).toContain(bumrah.id);
    }
  }, 30_000);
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

describe("wicketkeeper", () => {
  const keepers = catalogue.filter((p) => p.keeper).sort((a, b) => (b.career.stumpings ?? 0) - (a.career.stumpings ?? 0));
  const [dhoni, other] = [keepers[0]!, keepers[1]!];
  const xi = [dhoni, other, ...ravi.filter((p) => !p.keeper).slice(0, 9)];
  it("defaults to the keeper with the most stumpings", () => {
    expect(defaultKeeper([other, dhoni])).toBe(dhoni.id);
    expect(keeperOf(xi, { keeper: null })).toBe(dhoni.id);
  });
  it("keeps a chosen keeper, and ignores one who can't keep", () => {
    expect(keeperOf(xi, { keeper: other.id })).toBe(other.id);
    const fielder = xi.find((p) => !p.keeper)!;
    expect(keeperOf(xi, { keeper: fielder.id })).toBe(dhoni.id);
    expect(lineupIssues(xi, { order: xi.map((p) => p.id), overs: [], keeper: fielder.id })).toContain("Choose a wicketkeeper from your XI.");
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
