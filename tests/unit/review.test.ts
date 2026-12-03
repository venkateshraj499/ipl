import { describe, expect, it } from "vitest";
import { playMatch, playOn, stages, type MatchInput } from "@/lib/match/engine";
import { AREAS, fixes, luckText, moments, momentText, parText, phases, reviewMatch, summary, verdict } from "@/lib/match/review";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { playersOf } from "@/lib/mock/fixtures";
import { autoLineup } from "@/lib/rules/lineup";
import type { ChancePoint, Match, MatchLog, MatchReview, Player } from "@/lib/types";

const pause = () => Promise.resolve();
const nameOf = (id: string) => catalogue.find((p) => p.id === id)!.name;
const sheet = (name: string, xi: Player[]) => ({ name, ...autoLineup(xi) });

/** The first match with these teams that goes this way. */
function played(mine: Player[], theirs: Player[], want: (log: MatchLog) => boolean, change: Partial<MatchInput> = {}) {
  for (let seed = 1; ; seed++) {
    const input: MatchInput = { seed, battingFirst: "challenger", players: [...theirs, ...mine], champion: sheet("Meera", theirs), challenger: sheet("You", mine), tactics: null, ...change };
    const log = playMatch(input);
    if (want(log)) return { input, log };
  }
}
const lost = (mine: Player[], theirs: Player[], change: Partial<MatchInput> = {}) => played(mine, theirs, (l) => l.result!.winner === "champion" && l.innings.length === 2, change);
const asMatch = (x: ReturnType<typeof played>) => ({ ...x.input, log: x.log }) as unknown as Match;
const review = (x: ReturnType<typeof lost>) => reviewMatch(x.input, x.log, pause);

// A legal XI of some of the cheapest players.
const cheap = playersOf(["99d63244", "ad427b5c", "d4f9dbd4", "2e11c706", "b720a5d6", "e342e5fb", "fa463154", "66cf56a5", "2af1b6d2", "ea0cdc12", "0a67aec0"]);

describe("a hopeless XI", () => {
  const match = lost(cheap, championXIs.meera);
  it("is told the truth about the gap, and that money was left over", async () => {
    const r = await review(match);
    expect(r.winChance).toBeGreaterThan(0.002);
    expect(r.winChance).toBeLessThan(0.1);
    expect(verdict(r, "Meera", false)).toBe("Meera had a far stronger team");
    expect(luckText(r, false)).toContain("the likely result");
    const unspent = 100 - cheap.reduce((sum, p) => sum + p.priceCr, 0);
    expect(unspent).toBeGreaterThan(60);
    expect(r.unspent).toBe(unspent);
    const list = fixes(r, nameOf);
    expect(list[0]!.title).toBe("Spend more of your budget");
    expect(list[0]!.text).toContain(`₹${unspent.toFixed(1)}cr`);
    expect(list.some((f) => f.title.startsWith("Strengthen your"))).toBe(true);
    // Warner, KL Rahul and Kallis against three of the cheapest.
    const top = r.areas.find((a) => a.id === "top")!;
    expect(top.runs).toBeLessThan(-12);
    expect(top.theirs - top.yours).toBeGreaterThan(15);
    for (const a of r.areas) expect(a.runs).toBeLessThanOrEqual(3);
  });
  it("gets the same answer every time", async () => expect(await review(match)).toEqual(await review(match)));
  it("explains a lucky score", async () => {
    const r = await review(match);
    expect(r.par.side).toBe("challenger");
    expect(r.par.usual).toBeGreaterThan(100);
    expect(r.par.usual).toBeLessThan(140);
    expect(parText({ ...r, par: { side: "challenger", made: r.par.usual + 38, usual: r.par.usual } }, "Meera", false)).toContain("38 better than expected and still lost");
  });
});

describe("a planted weakness", () => {
  const xi = championXIs.ravi;
  const swapFor = (from: Player[], pick: (p: Player) => number, n: number) => {
    const spare = catalogue.filter((p) => !xi.includes(p) && !championXIs.arjun.includes(p));
    const weak = [...spare].filter((p) => pick(p) > 0).sort((a, b) => pick(a) - pick(b)).slice(0, n);
    return [...xi.filter((p) => !from.includes(p)), ...weak];
  };
  const worst = (r: MatchReview) => r.areas.reduce((a, b) => (b.runs < a.runs ? b : a)).id;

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
  const base: MatchReview = { winChance: 0.5, chances: [], par: { side: "champion", made: 170, usual: 172 }, areas, lineup: { batting: 0, bowling: 0 }, unspent: 1 };
  it("calls an even match luck, not weakness", () => {
    for (const won of [true, false]) {
      expect(verdict(base, "Meera", won)).toBe("The teams were even");
      expect(luckText(base, won)).toContain("could have gone either way");
    }
    expect(fixes(base, nameOf)).toEqual([{ title: "No clear weakness", text: expect.any(String) as string }]);
  });
  it("covers every chance from none to all, and never calls an upset likely", () => {
    for (let p = 0; p <= 100; p++) {
      const r = { ...base, winChance: p / 100 };
      for (const won of [true, false]) {
        expect(verdict(r, "Meera", won) === "You had the better team").toBe(p > 53);
        expect(luckText(r, won)).not.toMatch(/about (0|100) in/);
        expect(luckText(r, won).includes("likely result")).toBe(won ? p > 53 : p < 47);
      }
    }
  });
  it("reads right for a first innings on either side", () => {
    expect(parText(base, "Meera", false)).toContain("normal score");
    expect(parText({ ...base, par: { side: "champion", made: 220, usual: 172 } }, "Meera", false)).toContain("48 more than expected.");
    expect(parText({ ...base, par: { side: "champion", made: 220, usual: 172 } }, "Meera", true)).toContain("you still chased it");
    expect(parText({ ...base, par: { side: "champion", made: 130, usual: 172 } }, "Meera", false)).toContain("The chase");
    expect(parText({ ...base, par: { side: "champion", made: 130, usual: 172 } }, "Meera", true)).not.toContain("went wrong");
    expect(parText({ ...base, par: { side: "challenger", made: 130, usual: 172 } }, "Meera", false)).toContain("42 short.");
    expect(parText({ ...base, par: { side: "challenger", made: 130, usual: 172 } }, "Meera", true)).toContain("your bowling won it");
  });
});

describe("the chance of winning", () => {
  it("is right on average at every point of a match", () => {
    // What was said at the start of the 11th over of each innings, against what happened.
    const said: number[] = [], happened: number[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const x = played(championXIs.ravi, championXIs.arjun, () => true, { seed, battingFirst: seed % 2 ? "champion" : "challenger" });
      const log = playMatch({ ...x.input, seed });
      const squad = new Map(x.input.players.map((p) => [p.id, p]));
      for (const s of stages(log, x.input).filter((y) => y.over === 10)) {
        let won = 0;
        for (let k = 0; k < 24; k++) won += { challenger: 1, champion: 0, tie: 0.5 }[playOn(k * 31 + seed, { ...x.input, squad }, s, log.innings[0]!.score.runs) ?? "tie"];
        said.push(won / 24);
        happened.push(log.result!.winner === "challenger" ? 1 : 0);
      }
    }
    const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
    expect(Math.abs(mean(said) - mean(happened))).toBeLessThan(0.06);
    // And it knows the difference between a match going well and one going badly.
    const when = (lo: number, hi: number) => mean(happened.filter((_, i) => said[i]! >= lo && said[i]! < hi));
    expect(when(0, 0.15)).toBeLessThan(0.16);
    expect(when(0.6, 1.01)).toBeGreaterThan(0.6);
  }, 60_000);

  it.each([["a loss", (l: MatchLog) => l.result!.winner === "champion" && l.innings.length === 2], ["a win", (l: MatchLog) => l.result!.winner === "challenger" && l.innings.length === 2], ["a Super Over", (l: MatchLog) => l.innings.length > 2]] as const)("starts at the pre-match odds and ends at the result: %s", async (_, want) => {
    const x = played(championXIs.ravi, championXIs.arjun, want);
    const r = await review(x);
    const won = x.log.result!.winner === "challenger";
    expect(r.chances[0]).toEqual({ innings: 0, over: 0, chance: r.winChance });
    expect(r.chances.at(-1)!.chance).toBe(won ? 1 : 0);
    expect(r.chances.every((c) => c.chance >= 0 && c.chance <= 1)).toBe(true);
    const lines = summary(r, asMatch(x), nameOf);
    expect(lines.map((l) => l.label)).toEqual(["Turning point", won ? "What won it" : "Biggest gap", "Was it luck?"]);
    for (const l of lines) expect(l.text).not.toMatch(/undefined|NaN|null|\.\.|Meera’s’/);
    const { turning } = moments(r.chances);
    if (turning) expect(turning.after > turning.before).toBe(won);
  }, 20_000);
});

describe("moments", () => {
  const line = (x: number[], innings = 0): ChancePoint[] => x.map((chance, over) => ({ innings, over, chance }));
  it("ignore small moves, and find the one that decided it", () => {
    expect(moments(line([0.3, 0.28, 0.26, 0.22, 0.18, 0.14, 0.1, 0.06, 0.03, 0])).turning).toBeNull();
    const { list, turning } = moments(line([0.3, 0.5, 0.52, 0.2, 0.19, 0.18, 0.1, 0]));
    expect(turning).toEqual({ from: 2, to: 3, before: 0.52, after: 0.2 });
    expect(list).toContainEqual({ from: 0, to: 1, before: 0.3, after: 0.5 });
  });
  it("never overlap, and number at most three", () => {
    const { list } = moments(line([0.5, 0.2, 0.8, 0.1, 0.9, 0.3, 0.95, 0.1, 1]));
    expect(list.length).toBe(3);
    for (let i = 1; i < list.length; i++) expect(list[i]!.from).toBeGreaterThanOrEqual(list[i - 1]!.to);
  });
  it("say only what the scorecard says", async () => {
    let seen = 0;
    for (const want of ["champion", "challenger"] as const) {
      for (const battingFirst of ["champion", "challenger"] as const) {
        const x = played(championXIs.ravi, championXIs.arjun, (l) => l.result!.winner === want && l.innings.length === 2, { battingFirst });
        const r = await review(x);
        for (const m of moments(r.chances).list) {
          const { when, what } = momentText(m, r.chances, asMatch(x), nameOf);
          const i = x.log.innings[r.chances[m.from]!.innings]!;
          const balls = i.balls.filter((b) => b.over >= r.chances[m.from]!.over && b.over <= r.chances[m.to - 1]!.over);
          expect(when).toContain(`ver${m.to - m.from > 1 ? "s" : ""} ${r.chances[m.from]!.over + 1}`);
          const runs = balls.reduce((s, b) => s + b.runs, 0);
          expect(what).toMatch(runs === 0 ? /nothing/ : new RegExp(`\\b${runs} runs?\\b`));
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(3);
  }, 30_000);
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
