import { describe, expect, it } from "vitest";
import { playMatch, type MatchInput } from "@/lib/match/engine";
import { AREAS, fixes, parText, phases, reviewLoss, verdict } from "@/lib/match/review";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { playersOf } from "@/lib/mock/fixtures";
import { autoLineup } from "@/lib/rules/lineup";
import type { LossReview, Match, Player } from "@/lib/types";

const pause = () => Promise.resolve();
const nameOf = (id: string) => catalogue.find((p) => p.id === id)!.name;
const sheet = (name: string, xi: Player[]) => ({ name, ...autoLineup(xi) });

/** The first match with these teams that the challenger loses. */
function lost(mine: Player[], theirs: Player[], change: Partial<MatchInput> = {}) {
  for (let seed = 1; ; seed++) {
    const input: MatchInput = { seed, battingFirst: "challenger", players: [...theirs, ...mine], champion: sheet("Meera", theirs), challenger: sheet("You", mine), tactics: null, ...change };
    const log = playMatch(input);
    if (log.result!.winner === "champion" && log.innings.length === 2) return { input, log };
  }
}
const review = (x: ReturnType<typeof lost>) => reviewLoss(x.input, x.log, pause);

// A legal XI of some of the cheapest players.
const cheap = playersOf(["99d63244", "ad427b5c", "d4f9dbd4", "2e11c706", "b720a5d6", "e342e5fb", "fa463154", "66cf56a5", "2af1b6d2", "ea0cdc12", "0a67aec0"]);

describe("a hopeless XI", () => {
  const match = lost(cheap, championXIs.meera);
  it("is told the truth about the gap, and that money was left over", async () => {
    const r = await review(match);
    expect(r.winChance).toBeGreaterThan(0.002);
    expect(r.winChance).toBeLessThan(0.06);
    expect(verdict(r, "Meera").title).toBe("Meera had a far stronger team");
    const unspent = 100 - cheap.reduce((sum, p) => sum + p.priceCr, 0);
    expect(unspent).toBeGreaterThan(75);
    expect(r.unspent).toBe(unspent);
    const list = fixes(r, nameOf);
    expect(list[0]!.title).toBe("Spend more of your budget");
    expect(list[0]!.text).toContain(`₹${unspent.toFixed(1)}cr`);
    expect(list.some((f) => f.title.startsWith("Strengthen your"))).toBe(true);
    // Gayle, Kohli and Dravid against Jadhav, Lalit Yadav and Pujara.
    const top = r.areas.find((a) => a.id === "top")!;
    expect(top.runs).toBeLessThan(-12);
    expect(top.theirs - top.yours).toBeGreaterThan(25);
    for (const a of r.areas) expect(a.runs).toBeLessThanOrEqual(3);
  });
  it("gets the same answer every time", async () => expect(await review(match)).toEqual(await review(match)));
  it("explains a lucky score", async () => {
    const r = await review(match);
    expect(r.par.side).toBe("challenger");
    expect(r.par.usual).toBeGreaterThan(100);
    expect(r.par.usual).toBeLessThan(140);
    expect(parText({ ...r, par: { side: "challenger", made: r.par.usual + 38, usual: r.par.usual } }, "Meera")).toContain("38 better than expected");
  });
});

describe("a planted weakness", () => {
  const xi = championXIs.ravi;
  const swapFor = (from: Player[], pick: (p: Player) => number, n: number) => {
    const spare = catalogue.filter((p) => !xi.includes(p) && !championXIs.arjun.includes(p));
    const weak = [...spare].filter((p) => pick(p) > 0).sort((a, b) => pick(a) - pick(b)).slice(0, n);
    return [...xi.filter((p) => !from.includes(p)), ...weak];
  };
  const worst = (r: LossReview) => r.areas.reduce((a, b) => (b.runs < a.runs ? b : a)).id;

  it("in the top order is found", async () => {
    const opening = sheet("", xi).order.slice(0, 3);
    const team = swapFor(xi.filter((p) => opening.includes(p.id)), (p) => (p.position <= 3 && !p.keeper ? p.bat : 0), 3);
    expect(team).toHaveLength(11);
    expect(worst(await review(lost(team, championXIs.arjun)))).toBe("top");
  });

  it("in the bowling order is found as bowling", async () => {
    const bowlers = xi.filter((p) => p.bowl !== null && p.position > 6);
    const team = swapFor(bowlers, (p) => (p.bowl !== null && !p.partTime && p.position > 7 ? p.bowl : 0), bowlers.length);
    const r = await review(lost(team, championXIs.arjun));
    const bowling = r.areas.filter((a) => AREAS.find((x) => x.id === a.id)!.part === "bowl");
    expect(bowling.reduce((s, a) => s + a.runs, 0)).toBeLessThan(-8);
  });

  it("in the batting order is found, and auto-arrange doesn't count against an auto-arranged XI", async () => {
    const good = lost(xi, championXIs.arjun);
    expect((await review(good)).lineup).toEqual({ batting: 0, bowling: 0 });
    const upsideDown = sheet("You", xi);
    const bad = lost(xi, championXIs.arjun, { challenger: { ...upsideDown, order: [...upsideDown.order].reverse() } });
    const r = await review(bad);
    expect(r.lineup.batting).toBeGreaterThan(8);
    expect(fixes(r, nameOf).some((f) => f.title === "Change your batting order")).toBe(true);
  });
});

describe("the wording", () => {
  const areas = AREAS.map((a) => ({ id: a.id, runs: 0, yours: 60, theirs: 60, weakest: { id: cheap[0]!.id, rating: 50 } }));
  const base: LossReview = { winChance: 0.5, par: { side: "champion", made: 170, usual: 172 }, areas, lineup: { batting: 0, bowling: 0 }, unspent: 1 };
  it("calls an even match luck, not weakness", () => {
    expect(verdict(base, "Meera")).toEqual({ title: "The teams were even", text: expect.stringContaining("about 50 in 100") as string });
    expect(fixes(base, nameOf)).toEqual([{ title: "No clear weakness", text: expect.stringContaining("luck") as string }]);
  });
  it("covers every chance from none to all", () => {
    for (let p = 0; p <= 100; p++) {
      const v = verdict({ ...base, winChance: p / 100 }, "Meera");
      expect(v.title === "You had the better team").toBe(p > 53);
      expect(v.text).not.toMatch(/about (0|100) in/);
    }
  });
  it("reads right for a first innings on either side", () => {
    expect(parText(base, "Meera")).toContain("normal score");
    expect(parText({ ...base, par: { side: "champion", made: 220, usual: 172 } }, "Meera")).toContain("48 more than expected");
    expect(parText({ ...base, par: { side: "champion", made: 130, usual: 172 } }, "Meera")).toContain("The chase");
    expect(parText({ ...base, par: { side: "challenger", made: 130, usual: 172 } }, "Meera")).toContain("42 short");
  });
});

describe("phases", () => {
  it("add up to both totals", () => {
    const { input, log } = lost(cheap, championXIs.meera);
    const { lines } = phases({ ...input, log } as unknown as Match);
    for (const [key, side] of [["yours", "challenger"], ["theirs", "champion"]] as const) {
      const score = log.innings.find((i) => i.batting === side)!.score;
      const sum = (f: "runs" | "wickets" | "balls") => lines.reduce((s, l) => s + l[key][f], 0);
      expect({ runs: sum("runs"), wickets: sum("wickets"), balls: sum("balls") }).toEqual(score);
    }
  });
});
