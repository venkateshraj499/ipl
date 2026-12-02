// Turns ball-by-ball files into per-player totals.
import { readdirSync } from "node:fs";
import { at, readJson, writeJson } from "./lib.ts";

type Delivery = {
  batter: string; bowler: string; non_striker: string;
  runs: { batter: number; total: number };
  extras?: Record<string, number>;
  wickets?: { kind: string; player_out: string; fielders?: { name?: string }[] }[];
};
type Match = {
  info: { season: string | number; dates: string[]; players: Record<string, string[]>; registry: { people: Record<string, string> }; player_of_match?: string[] };
  innings: { team: string; super_over?: boolean; overs: { over: number; deliveries: Delivery[] }[] }[];
};

/** [balls, runs, wickets] by "season|phase". */
export type Split = Record<string, [number, number, number]>;
export type Innings = { m: number; season: string; pos?: number; out?: boolean; ph: [number, number, number][] };
export type Raw = {
  players: Record<string, { name: string; matches: number; seasons: number[]; potm: number; stumpings: number; positions: number[]; teams: Record<string, number> }>;
  batting: Record<string, Innings[]>;
  bowling: Record<string, Innings[]>;
  /** "batter|bowler" -> "season|phase" -> [balls, runs, wickets] */
  pairs: Record<string, Split>;
  league: Split;
  bowlLeague: Split;
  /** outcome counts by phase: 0,1,2,3,4,6,W */
  outcomes: number[][];
  extras: { wides: number; noballs: number; byes: number; balls: number; perPhase: number[][] };
  /** first-innings run expectancy sums by [over][wickets] = [n, runsRemaining] */
  re: number[][][];
  /** balls faced by batting position: [total balls, innings] */
  posBalls: [number, number][];
  first: { season: string; runs: number; wickets: number }[];
};

const phaseOf = (o: number) => (o < 6 ? 0 : o < 15 ? 1 : 2);
const BOWLER_WICKETS = new Set(["bowled", "caught", "lbw", "stumped", "caught and bowled", "hit wicket"]);
const NOT_OUT = new Set(["retired hurt", "retired not out"]);

const raw: Raw = {
  players: {}, batting: {}, bowling: {}, pairs: {}, league: {}, bowlLeague: {},
  outcomes: [0, 1, 2].map(() => new Array<number>(7).fill(0)),
  extras: { wides: 0, noballs: 0, byes: 0, balls: 0, perPhase: [0, 1, 2].map(() => [0, 0, 0]) },
  re: Array.from({ length: 20 }, () => Array.from({ length: 10 }, () => [0, 0])),
  posBalls: Array.from({ length: 11 }, () => [0, 0] as [number, number]),
  first: [],
};
const add = (s: Split, k: string, b: number, r: number, w: number) => {
  const v = (s[k] ??= [0, 0, 0]);
  v[0] += b; v[1] += r; v[2] += w;
};

const files = readdirSync(at("ipl")).filter((f) => f.endsWith(".json")).sort();
files.forEach((f, mi) => {
  const { info, innings } = readJson<Match>(at("ipl", f));
  const id = (n: string) => {
    const x = info.registry.people[n];
    if (!x) throw new Error(`${f}: no id for ${n}`);
    return x;
  };
  const season = String(info.season);
  const year = Number(info.dates[0]!.slice(0, 4));
  for (const [, names] of Object.entries(info.players)) {
    for (const n of names) {
      const p = (raw.players[id(n)] ??= { name: n, matches: 0, seasons: [], potm: 0, stumpings: 0, positions: [], teams: {} });
      p.matches++;
      if (!p.seasons.includes(year)) p.seasons.push(year);
    }
  }
  for (const n of info.player_of_match ?? []) raw.players[id(n)]!.potm++;

  let inn = 0;
  for (const i of innings) {
    if (i.super_over) continue;
    const order: string[] = [];
    const bat: Record<string, Innings> = {};
    const bowl: Record<string, Innings> = {};
    let runs = 0, wkts = 0, legal = 0;
    const marks: [number, number, number][] = [];
    for (const o of i.overs) {
      const ph = phaseOf(o.over);
      const key = `${season}|${ph}`;
      marks.push([o.over, wkts, runs]);
      for (const d of o.deliveries) {
        const b = id(d.batter), w = id(d.bowler);
        for (const n of [d.batter, d.non_striker]) if (!order.includes(id(n))) order.push(id(n));
        const ex = d.extras ?? {};
        const wide = "wides" in ex, nb = "noballs" in ex;
        const wk = d.wickets ?? [];
        for (const x of wk) {
          if (x.kind !== "stumped") continue;
          for (const fl of x.fielders ?? []) {
            const fid = fl.name && info.registry.people[fl.name];
            if (fid && raw.players[fid]) raw.players[fid].stumpings++;
          }
        }
        const bi = (bat[b] ??= { m: mi, season, pos: order.indexOf(b) + 1, ph: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] });
        const bo = (bowl[w] ??= { m: mi, season, ph: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] });
        // Run-outs are not the batter's scoring skill alone, but they do end the innings; count striker dismissals.
        const strikerOut = wk.some((x) => x.player_out === d.batter && !NOT_OUT.has(x.kind));
        const bowlerOut = wk.filter((x) => BOWLER_WICKETS.has(x.kind)).length;
        const pr = (raw.pairs[`${b}|${w}`] ??= {});
        if (!wide) {
          bi.ph[ph]![0]++; bi.ph[ph]![1] += d.runs.batter; bi.ph[ph]![2] += strikerOut ? 1 : 0;
          if (strikerOut) bi.out = true;
          add(raw.league, key, 1, d.runs.batter, strikerOut ? 1 : 0);
          add(pr, key, 1, d.runs.batter, bowlerOut);
          const oc = raw.outcomes[ph]!;
          if (strikerOut) oc[6]!++;
          else oc[Math.min(5, d.runs.batter === 6 ? 5 : d.runs.batter >= 4 ? 4 : d.runs.batter)]!++;
        }
        const conceded = d.runs.batter + (ex.wides ?? 0) + (ex.noballs ?? 0);
        const lg = wide || nb ? 0 : 1;
        bo.ph[ph]![0] += lg; bo.ph[ph]![1] += conceded; bo.ph[ph]![2] += bowlerOut;
        add(raw.bowlLeague, key, lg, conceded, bowlerOut);
        const e = raw.extras, ep = e.perPhase[ph]!;
        if (wide) { e.wides++; ep[0]!++; } else if (nb) { e.noballs++; ep[1]!++; }
        e.balls += lg; ep[2]! += lg;
        e.byes += (ex.byes ?? 0) + (ex.legbyes ?? 0);
        runs += d.runs.total; legal += lg;
        wkts += wk.filter((x) => !NOT_OUT.has(x.kind)).length;
      }
    }
    if (inn === 0 && (legal >= 114 || wkts >= 10)) {
      for (const [o, w, r] of marks) if (o < 20 && w < 10) { const c = raw.re[o]![w]!; c[0]!++; c[1]! += runs - r; }
      raw.first.push({ season, runs, wickets: wkts });
    }
    order.forEach((p, k) => {
      raw.players[p]!.positions.push(k + 1);
      const bl = bat[p] ? bat[p].ph[0]![0] + bat[p].ph[1]![0] + bat[p].ph[2]![0] : 0;
      if (k < 11) { raw.posBalls[k]![0] += bl; raw.posBalls[k]![1]++; }
    });
    for (const [p, x] of Object.entries(bat)) (raw.batting[p] ??= []).push(x);
    for (const [p, x] of Object.entries(bowl)) (raw.bowling[p] ??= []).push(x);
    inn++;
  }
});
// National sides from T20 internationals, for overseas status.
for (const f of readdirSync(at("t20i")).filter((x) => x.endsWith(".json"))) {
  const { info } = readJson<Match>(at("t20i", f));
  for (const [team, names] of Object.entries(info.players)) {
    for (const n of names) {
      const p = raw.players[info.registry.people[n] ?? ""];
      if (p) p.teams[team] = (p.teams[team] ?? 0) + 1;
    }
  }
}
writeJson(at("raw.json"), raw);
console.log(`${files.length} matches, ${Object.keys(raw.players).length} players`);
