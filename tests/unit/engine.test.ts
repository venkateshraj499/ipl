import { describe, expect, it } from "vitest";
import { playMatch, playOut, type MatchInput } from "@/lib/match/engine";
import { rng } from "@/lib/match/rng";
import { overTotals, scorecard } from "@/lib/match/summary";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { autoLineup, MAX_OVERS } from "@/lib/rules/lineup";
import { fillXI } from "@/lib/rules/team";
import type { Decision, DecisionPoint, MatchLog, Player, Side } from "@/lib/types";

const sheet = (name: string, xi: Player[]) => ({ name, ...autoLineup(xi) });
const players = [...championXIs.arjun, ...championXIs.ravi];
const input = (seed: number, battingFirst: Side = "champion"): MatchInput => ({ seed, battingFirst, players, champion: sheet("Arjun", championXIs.arjun), challenger: sheet("Ravi", championXIs.ravi), tactics: null });

describe("a match", () => {
  const logs = Array.from({ length: 300 }, (_, s) => playMatch(input(s, s % 2 ? "champion" : "challenger")));

  it("is the same every time for the same seed", () => {
    expect(playMatch(input(5))).toEqual(playMatch(input(5)));
    expect(playMatch(input(5))).not.toEqual(playMatch(input(6)));
  });

  it("obeys over, wicket and total rules", () => {
    for (const log of logs) {
      expect(log.result).not.toBeNull();
      log.innings.forEach((inn, k) => {
        const maxBalls = inn.superOver ? 6 : 120, maxWickets = inn.superOver ? 2 : 10;
        let runs = 0, wickets = 0, legal = 0;
        const dismissed = new Set<string>();
        for (const b of inn.balls) {
          expect(dismissed.has(b.striker) || dismissed.has(b.nonStriker)).toBe(false);
          expect(b.striker).not.toBe(b.nonStriker);
          runs += b.runs;
          if (b.wicket) {
            wickets++;
            dismissed.add(b.wicket.out);
            if (b.freeHit) expect(b.wicket.kind).toBe("run out");
          }
          if (b.ball !== "wd" && !b.ball.startsWith("nb")) legal++;
          expect(b.score).toEqual({ runs, wickets, balls: legal });
        }
        expect(inn.score).toEqual({ runs, wickets, balls: legal });
        expect(legal).toBeLessThanOrEqual(maxBalls);
        expect(wickets).toBeLessThanOrEqual(maxWickets);
        const chased = inn.target !== null && runs >= inn.target;
        expect(legal === maxBalls || wickets === maxWickets || chased).toBe(true);
        if (inn.target !== null) expect(inn.target).toBe(log.innings[k - 1]!.score.runs + 1);
        expect(inn.balls.at(-1)!.next).toBeNull();
        expect(inn.balls.slice(0, -1).every((b) => b.next !== null)).toBe(true);
      });
    }
  });

  it("follows each side's bowling plan and limits", () => {
    const teams = input(0);
    for (const log of logs) {
      for (const inn of log.innings.filter((i) => !i.superOver)) {
        const field = inn.batting === "champion" ? teams.challenger : teams.champion;
        const bowlers = overTotals(inn.balls).map((o) => inn.balls.find((b) => b.over === o.over)!.bowler);
        bowlers.forEach((b, i) => expect(b).toBe(field.overs[i]));
        for (const b of bowlers) expect(bowlers.filter((x) => x === b).length).toBeLessThanOrEqual(MAX_OVERS);
        for (const b of inn.balls) if (b.wicket?.fielder) expect(field.order).toContain(b.wicket.fielder);
      }
    }
  });

  it("gives the win to the higher score and breaks ties with Super Overs", () => {
    for (const { innings, result } of logs) {
      const [x, y] = innings.slice(-2);
      const ahead = x!.score.runs > y!.score.runs ? x! : y!;
      expect(x!.score.runs).not.toBe(y!.score.runs);
      expect(result!.winner).toBe(ahead.batting);
      expect(innings.length % 2).toBe(0);
    }
    const tied = Array.from({ length: 1500 }, (_, s) => playMatch(input(s + 5000))).filter((l) => l.innings.length > 2);
    expect(tied.length).toBeGreaterThan(3);
    for (const { innings, result } of tied) {
      expect(innings[0]!.score.runs).toBe(innings[1]!.score.runs);
      expect(innings[2]!.superOver).toBe(true);
      expect(innings[2]!.batting).toBe(innings[1]!.batting);
      expect(result!.margin).toBe("Super Over");
      if (innings.length > 4) expect(innings[4]!.batting).not.toBe(innings[2]!.batting);
    }
  });

  it("has a scorecard that adds up", () => {
    for (const log of logs) {
      const inn = log.innings[0]!;
      const order = input(0)[inn.batting].order;
      const c = scorecard(inn.balls, order);
      expect(c.batting.reduce((s, b) => s + b.runs, 0) + c.extras.total).toBe(inn.score.runs);
      expect(c.extras.b + c.extras.lb + c.extras.w + c.extras.nb).toBe(c.extras.total);
      // Bowlers' runs plus byes and leg byes make the total too.
      expect(c.bowling.reduce((s, b) => s + b.runs, 0) + c.extras.b + c.extras.lb).toBe(inn.score.runs);
      expect(c.bowling.every((b) => b.maidens <= Math.floor(b.balls / 6))).toBe(true);
      expect(c.batting.filter((b) => b.wicket).length).toBe(inn.score.wickets);
      expect(c.bowling.reduce((s, b) => s + b.balls, 0)).toBe(inn.score.balls);
      expect(c.batting.length + c.yetToBat.length).toBe(11);
      expect(overTotals(inn.balls).reduce((s, o) => s + o.runs, 0)).toBe(inn.score.runs);
    }
  });

  it("produces believable T20 scores", () => {
    const first = logs.map((l) => l.innings[0]!.score);
    const mean = first.reduce((s, x) => s + x.runs, 0) / first.length;
    const wk = first.reduce((s, x) => s + x.wickets, 0) / first.length;
    expect(mean).toBeGreaterThan(150);
    expect(mean).toBeLessThan(190);
    expect(wk).toBeGreaterThan(4);
    expect(wk).toBeLessThan(8);
  });

  it("never leaves a gap in the commentary", () => {
    for (const log of logs.slice(0, 60)) for (const inn of log.innings) for (const b of inn.balls) expect(b.text).toMatch(/^[^{}]{4,}[.]$/);
  });
});

describe("tactical matches", () => {
  const start = (seed: number, everyBowler = false): MatchInput => ({ ...input(seed, seed % 2 ? "champion" : "challenger"), tactics: { decisions: [], everyBowler } });

  it("stops at each decision and never changes balls already bowled", () => {
    let log: MatchLog = playMatch(start(3));
    let decisions: Decision[] = [];
    let seen: string[] = [];
    const flat = (l: MatchLog) => l.innings.flatMap((i) => i.balls.map((b) => JSON.stringify(b)));
    for (let k = 0; log.pending; k++) {
      expect(log.result).toBeNull();
      expect(flat(log).slice(0, seen.length)).toEqual(seen);
      seen = flat(log);
      const p = log.pending;
      const d: Decision = p.kind === "bat" ? { key: p.key, intent: p.options[k % 3]!.intent } : { key: p.key, bowler: p.bowlers[k % p.bowlers.length]!.id, plan: p.plans[k % 3]!.plan };
      decisions = [...decisions, d];
      log = playMatch({ ...start(3), tactics: { decisions, everyBowler: false } });
    }
    expect(log.result).not.toBeNull();
    expect(decisions.length).toBeGreaterThanOrEqual(4);
    expect(decisions.length).toBeLessThanOrEqual(10);
  });

  it("keeps bowling legal whatever the user picks", () => {
    for (let seed = 0; seed < 60; seed++) {
      const r = rng(seed);
      const decisions: Decision[] = [];
      let log = playMatch({ ...start(seed, true) });
      while (log.pending) {
        const p = log.pending;
        if (p.kind === "bowl") expect(p.bowlers.some((b) => b.id === p.recommended.bowler)).toBe(true);
        decisions.push(p.kind === "bat" ? { key: p.key, intent: p.options[Math.floor(r() * 3)]!.intent } : { key: p.key, bowler: p.bowlers[Math.floor(r() * p.bowlers.length)]!.id, plan: p.plans[Math.floor(r() * 3)]?.plan ?? null });
        log = playMatch({ ...start(seed, true), tactics: { decisions, everyBowler: true } });
      }
      for (const inn of log.innings.filter((i) => !i.superOver && i.batting === "champion")) {
        const bowlers = overTotals(inn.balls).map((o) => inn.balls.find((b) => b.over === o.over)!.bowler);
        bowlers.forEach((b, i) => expect(b).not.toBe(bowlers[i - 1]));
        for (const b of bowlers) expect(bowlers.filter((x) => x === b).length).toBeLessThanOrEqual(MAX_OVERS);
      }
    }
  });

  it("with every recommended call is exactly the full simulation, and lists each call", () => {
    for (let s = 0; s < 40; s++) {
      const log = playOut(start(s)).log;
      const calls = log.innings.flatMap((i) => i.calls ?? []);
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect(c.chosen).toEqual(c.recommended);
      const plain = { ...log, innings: log.innings.map((i) => Object.fromEntries(Object.entries(i).filter(([k]) => k !== "calls"))) };
      expect(plain).toEqual(playMatch({ ...start(s), tactics: null }));
    }
  });

  it("rewards sensible calls over poor ones", () => {
    const wins = (f: (p: DecisionPoint) => Decision) => {
      let n = 0;
      for (let s = 0; s < 400; s++) {
        const decisions: Decision[] = [];
        let log = playMatch(start(s));
        while (log.pending) {
          decisions.push(f(log.pending));
          log = playMatch({ ...start(s), tactics: { decisions, everyBowler: false } });
        }
        if (log.result!.winner === "challenger") n++;
      }
      return n;
    };
    const sensible = wins((p) => p.recommended);
    const poor = wins((p) => (p.kind === "bat" ? { key: p.key, intent: p.over < 12 ? "attack" : "defend" } : { ...p.recommended, bowler: p.bowlers.at(-1)!.id, plan: "variation" }));
    expect(sensible).toBeGreaterThan(poor + 10);
  }, 60_000);
});

describe("any legal XI", () => {
  it("can be played", () => {
    const locked = new Set(championXIs.arjun.map((p) => p.id));
    for (let s = 0; s < 25; s++) {
      const xi = fillXI([], catalogue, { locked, lostXIs: [] }, rng(s + 1))!;
      const log = playMatch({ seed: s, battingFirst: "champion", players: [...championXIs.arjun, ...xi], champion: sheet("Arjun", championXIs.arjun), challenger: sheet("Me", xi), tactics: null });
      expect(log.result).not.toBeNull();
    }
  });
});

describe("the champion", () => {
  // Auto-picked challengers who can't use the champion's players. Around 50% would mean a champion no better than they are.
  it.each([["Arjun", championXIs.arjun, 37], ["Meera", championXIs.meera, 47]] as const)("%s is hard to beat", (name, xi, most) => {
    const locked = new Set(xi.map((p) => p.id));
    let wins = 0, n = 0;
    for (let t = 0; t < 20; t++) {
      const mine = fillXI([], catalogue, { locked, lostXIs: [] }, rng(t + 70))!;
      for (let k = 0; k < 150; k++, n++) {
        const log = playMatch({ seed: Math.imul(t * 1000 + k + 1, 2654435761) >>> 0, battingFirst: k % 2 ? "champion" : "challenger", players: [...xi, ...mine], champion: sheet(name, xi), challenger: sheet("Me", mine), tactics: null });
        if (log.result!.winner === "challenger") wins++;
      }
    }
    expect((100 * wins) / n).toBeLessThan(most);
    expect((100 * wins) / n).toBeGreaterThan(20);
  }, 60_000);
});
