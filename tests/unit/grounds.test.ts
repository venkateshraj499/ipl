import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { describe as say } from "@/lib/match/commentary";
import { groupOf, playMatch, type MatchInput } from "@/lib/match/engine";
import { bestGround, fitOf, groundFit, helps } from "@/lib/match/fit";
import { GROUND_IDS, GROUNDS, groundOf, type GroundId } from "@/lib/match/grounds";
import { callToss, type StoredMatch } from "@/lib/match/stored";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { autoLineup } from "@/lib/rules/lineup";
import type { Player, Side } from "@/lib/types";

const sheet = (name: string, xi: Player[]) => ({ name, ...autoLineup(xi) });
const players = [...championXIs.arjun, ...championXIs.ravi];
const input = (seed: number, ground?: GroundId | null, battingFirst: Side = seed % 2 ? "champion" : "challenger"): MatchInput => ({
  seed, battingFirst, players, champion: sheet("Arjun", championXIs.arjun), challenger: sheet("Ravi", championXIs.ravi), tactics: null, ...(ground === undefined ? {} : { ground }),
});
const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

describe("a neutral ground", () => {
  it("plays exactly as matches did before grounds", () => {
    // Worked out with the engine from before grounds, so old matches keep their scores.
    const before = "3bf6cb1eb1ef4a8d";
    expect(hash(Array.from({ length: 30 }, (_, s) => playMatch(input(s))))).toBe(before);
    expect(hash(Array.from({ length: 30 }, (_, s) => playMatch(input(s, null))))).toBe(before);
  });
});

describe("each ground", () => {
  const N = 240;
  const stats = (ground: GroundId | null) => {
    let first = 0, chased = 0, sixes = 0, wickets = 0, spinWickets = 0;
    for (let s = 0; s < N; s++) {
      const log = playMatch(input(s + 1000, ground));
      first += log.innings[0]!.score.runs;
      if (log.result!.winner === log.innings[1]!.batting) chased++;
      for (const inn of log.innings.slice(0, 2)) {
        for (const b of inn.balls) {
          if (b.batRuns === 6) sixes++;
          if (b.wicket && b.wicket.kind !== "run out") {
            wickets++;
            if (/Spin/.test(groupOf(b.bowler) ?? "")) spinWickets++;
          }
        }
      }
    }
    return { first: first / N, chased: chased / N, sixes: sixes / N, spin: spinWickets / wickets };
  };
  const neutral = stats(null);
  const on = Object.fromEntries(GROUND_IDS.map((g) => [g, stats(g)])) as Record<GroundId, ReturnType<typeof stats>>;

  it("keeps first-innings scores between 150 and 200", () => {
    for (const g of GROUND_IDS) {
      expect(on[g].first, g).toBeGreaterThan(150);
      expect(on[g].first, g).toBeLessThan(200);
    }
  });
  it("does what it says", () => {
    expect(on.belter.first).toBeGreaterThan(neutral.first + 12);
    expect(on.belter.sixes).toBeGreaterThan(neutral.sixes * 1.25);
    expect(on.big.sixes).toBeLessThan(neutral.sixes * 0.8);
    expect(on.dust.spin).toBeGreaterThan(neutral.spin);
    expect(on.green.first).toBeLessThan(neutral.first);
    expect(on.dew.chased).toBeGreaterThan(neutral.chased);
  });
  it("keeps every rate within 30% of normal, except sixes", () => {
    for (const g of GROUNDS) {
      const c = g.conditions;
      const all = [...c.run, ...c.wkt, ...c.pace.run, ...c.pace.wkt, ...c.spin.run, ...c.spin.wkt, ...(c.wrist ? [c.wrist.run, c.wrist.wkt] : []), ...(c.dew ? Object.values(c.dew) : []), ...(c.wear ? Object.values(c.wear) : [])];
      for (const x of all) expect(Math.abs(x - 1), g.id).toBeLessThanOrEqual(0.3 + 1e-9);
    }
  });
});

describe("the toss", () => {
  const match = (ground: GroundId | null, seed = 3): StoredMatch => ({
    id: "t", kind: "practice", mode: "full", opponent: "x", startedAt: 0, ground, champion: input(0).champion, challenger: input(0).challenger, teamName: "",
    face: "heads", call: null, tossWinner: null, battingFirst: null, seed, everyBowler: false, decisions: [], playedAt: null, outcome: null, settledAt: null, shieldUntil: null, defencesBefore: 0,
  });
  const champion = (ground: GroundId | null, seed?: number) => callToss(match(ground, seed), "tails", (m, battingFirst) => ({ ...m, battingFirst })).battingFirst;

  it("follows what captains do at the ground when the champion wins it", () => {
    expect(champion("dust")).toBe("champion");
    expect(champion("dew")).toBe("challenger");
    expect(champion("belter")).toBe("challenger");
  });
  it("is a coin's choice where there's no habit", () => {
    const firsts = new Set(Array.from({ length: 30 }, (_, s) => champion("green", s)));
    expect(firsts).toEqual(new Set(["champion", "challenger"]));
  });
});

describe("ground fit", () => {
  const fit = groundFit(championXIs.arjun, autoLineup(championXIs.arjun), 6);

  it("scores every ground around the XI's average", () => {
    expect(Object.keys(fit).sort()).toEqual([...GROUND_IDS].sort());
    expect(Math.abs(GROUND_IDS.reduce((s, g) => s + fit[g], 0))).toBeLessThan(1e-6);
  });
  it("never suggests the ground the champion won on", () => {
    const best = bestGround(fit, null);
    expect(bestGround(fit, best)).not.toBe(best);
  });
  it("labels big gaps", () => {
    expect(fitOf(5)).toBe("suits");
    expect(fitOf(0)).toBe("ok");
    expect(fitOf(-5)).toBe("poor");
  });
  it("tags the players a ground helps", () => {
    const tagged = (g: GroundId) => catalogue.filter((p) => helps(p, g)).map((p) => p.name);
    expect(tagged("dust")).toContain("Ravichandran Ashwin");
    expect(tagged("big")).toContain("Yuzvendra Chahal");
    expect(tagged("green")).toContain("Jasprit Bumrah");
    expect(tagged("belter")).toContain("Andre Russell");
    for (const g of GROUND_IDS) expect(tagged(g).length, g).toBeGreaterThan(5);
  });
});

describe("ground commentary", () => {
  const line = (ground: GroundId | null, u: number) => say({ batter: "Russell", bowler: "Rashid", fielder: null, out: "Russell", spin: false, ball: "6", wicket: null, u, ground });
  it("mentions the ground now and then, never on a neutral one", () => {
    const us = Array.from({ length: 200 }, (_, k) => k / 200);
    const local = us.filter((u) => /belter|Short boundary/.test(line("belter", u))).length;
    expect(local).toBeGreaterThan(20);
    expect(local).toBeLessThan(100);
    expect(us.some((u) => /belter|Short boundary/.test(line(null, u)))).toBe(false);
  });
  it("has a name and a habit for every ground", () => {
    for (const g of GROUND_IDS) expect(groundOf(g).name.length).toBeGreaterThan(3);
  });
});
