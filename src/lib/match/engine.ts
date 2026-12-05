import simJson from "@/data/sim.json";
import { shortNames } from "@/lib/names";
import { defaultKeeper, OVERS, phaseOf } from "@/lib/rules/lineup";
import type { Ball, BallEvent, Call, Decision, DecisionPoint, InningsLog, InningsScore, Lineup, MatchLog, MatchResult, Player, Side, TeamSheet, Wicket } from "@/lib/types";
import { describe } from "./commentary";
import { conditionsOf, type Conditions, type GroundId } from "./grounds";
import { ballRng, type Seed } from "./rng";
import { applyBowler, batPoint, BOWL_PLAN, bowlPoint, INTENT, isPoint, SET_BATTER, type Situation } from "./tactics";

// Plays a whole match from a seed. The probabilities are the ones the prices were simulated with (pipeline/sim.ts).
type SimPlayer = { group: string | null; batRun: number[]; batWkt: number[]; bowlRun: number[]; bowlWkt: number[]; vs: Record<string, number>; to: Record<string, number> };
type SimData = { outcomes: number[][]; extras: number[][]; byes: number; handType: Record<string, number>; players: Record<string, SimPlayer> };
const sim = simJson as unknown as SimData;

const RUNS = [0, 1, 2, 3, 4, 6] as const;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const refs = sim.outcomes.map((o) => {
  const n = o.reduce((a, b) => a + b, 0);
  const w = o[6]! / n;
  const run = o.slice(0, 6).map((x) => x / (n - o[6]!));
  const mean = run.reduce((s, p, i) => s + p * RUNS[i]!, 0);
  return { w, run, mean, perBall: mean * (1 - w) };
});
const extras = sim.extras.map((e) => ({ wide: e[0]! / e[2]!, noBall: e[1]! / e[2]! }));

/** Chances of 0,1,2,3,4,6 tilted so the average is m times normal, then sixes scaled by `six` (the ground). */
const cache = new Map<number, number[]>();
function runTable(phase: number, m: number, six = 1): number[] {
  const step = Math.round(clamp(m, 0.4, 2.2) / 0.02);
  const key = phase * 1000 + step + Math.round(six * 100) * 10000;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = refs[phase]!;
  const target = r.mean * step * 0.02;
  const tilt = (t: number) => {
    const p = r.run.map((x, k) => x * Math.exp(t * RUNS[k]!));
    const s = p.reduce((a, b) => a + b, 0);
    return p.map((x) => x / s);
  };
  let lo = -3, hi = 3;
  for (let k = 0; k < 40; k++) {
    const t = (lo + hi) / 2;
    if (tilt(t).reduce((s, p, j) => s + p * RUNS[j]!, 0) < target) lo = t;
    else hi = t;
  }
  const p = tilt((lo + hi) / 2);
  const d = p[5]! * Math.abs(six - 1);
  // Fewer sixes: most become fours or twos. More sixes: they come from dots, singles and fours.
  const shift = six < 1 ? [0, 0.25, 0.3, 0.1, 0.35, -1] : [-0.45, -0.25, 0, 0, -0.3, 1];
  if (six !== 1) for (let k = 0; k < 6; k++) p[k]! += shift[k]! * d;
  let c = 0;
  const table = p.map((x) => (c += x));
  cache.set(key, table);
  return table;
}

/** The engine's bowling group: rightPace, leftPace, offSpin, leftSpin, wristSpin, or null for non-bowlers. */
export const groupOf = (id: string): string | null => sim.players[id]?.group ?? null;

type Squad = Map<string, Player>;

/** Who a captain sends in for a Super Over: death-overs batting, plus how hard they hit (career strike rate, steadied for short careers). */
export function hitting(p: Player): number {
  const sr = ((p.career.runs + 260) / (p.career.balls + 200)) * 100;
  return p.batPhase[2]! + 0.35 * (sr - 140);
}
type InningsInput = {
  seed: Seed; index: number; batting: Side; order: string[]; overs: string[]; fielders: string[]; candidates: string[];
  /** The fielding side's chosen keeper, if any. */
  keeper?: string | null;
  maxWickets: number; target: number | null; superOver: boolean; squad: Squad; names: Map<string, string>;
  /** Which side of this innings a user is calling. The other side (or both) plays the recommended calls. */
  control: { side: "bat" | "bowl"; decisions: Map<string, Decision>; everyBowler: boolean } | null;
  /** Play on from the start of this over. */
  from?: Stage;
  /** Only the score is wanted, so the balls aren't kept or described. */
  scoreOnly?: boolean;
  ground: Conditions;
  /** Which ground it is, for the commentary. */
  at?: GroundId | null;
};
/** The state of play at the start of an over in one of the two main innings. */
export type Stage = { innings: 0 | 1; over: number; score: InningsScore; batters: [string, string]; faced: Map<string, number> };

function wicketFor(rnd: () => number, x: { striker: string; nonStriker: string; bowler: string; spin: boolean; keeper: string; fielders: string[] }): Wicket {
  const outfield = x.fielders.filter((f) => f !== x.bowler && f !== x.keeper);
  const anyone = () => outfield[Math.floor(rnd() * outfield.length)]!;
  const u = rnd();
  if (u < 0.08) return { out: rnd() < 0.55 ? x.striker : x.nonStriker, kind: "run out", fielder: rnd() < 0.25 ? x.keeper : anyone() };
  const v = rnd();
  const [bowled, lbw, stumped] = x.spin ? [0.14, 0.22, 0.29] : [0.2, 0.26, 0.26];
  if (v < bowled) return { out: x.striker, kind: "bowled", fielder: null };
  if (v < lbw) return { out: x.striker, kind: "lbw", fielder: null };
  if (v < stumped) return { out: x.striker, kind: "stumped", fielder: x.keeper };
  const c = rnd();
  const own = x.spin ? 0.06 : 0.02;
  const behind = own + (x.spin ? 0.09 : 0.24);
  return { out: x.striker, kind: "caught", fielder: c < own ? x.bowler : c < behind ? x.keeper : anyone() };
}

function playInnings(g: InningsInput): InningsLog & { pending: DecisionPoint | null } {
  const { order, target, squad, names, control, from } = g;
  let overs = g.overs;
  let bat = INTENT.balanced, plan: keyof typeof BOWL_PLAN | null = null, pending: DecisionPoint | null = null;
  const balls: BallEvent[] = [];
  const score: InningsScore = from ? { ...from.score } : { runs: 0, wickets: 0, balls: 0 };
  const maxBalls = overs.length * 6;
  const nameOf = (id: string) => names.get(id) ?? id;
  const keeper = g.keeper && g.fielders.includes(g.keeper) && squad.get(g.keeper)!.keeper ? g.keeper : (defaultKeeper(g.fielders.map((id) => squad.get(id)!)) ?? g.fielders[0]!);
  const faced = new Map(from?.faced);
  const made = new Map<string, number>();
  const taken = new Map<string, number>();
  const calls: Call[] = [];
  let a = from?.batters[0] ?? order[0]!, b = from?.batters[1] ?? order[1]!, next = 2 + score.wickets, freeHit = false, seq = 0, done = false;

  for (let o = from?.over ?? 0; o < overs.length && !done; o++) {
    // Playing on from the middle, the calls are made afresh.
    const askPlan = isPoint(o, g.superOver) || o === from?.over;
    // A bowler the user picked stays picked, even if they later stop choosing every over.
    const everyOver = control?.side === "bowl" && !g.superOver && (control.everyBowler || control.decisions.has(`${g.index}:${o}`));
    if (askPlan || everyOver) {
      const at: Situation = { key: `${g.index}:${o}`, innings: g.index, over: o, superOver: g.superOver, score: { ...score }, target, maxBalls, batters: [a, b], overs, candidates: g.candidates, squad, faced };
      const points = [...(askPlan ? [batPoint(at)] : []), bowlPoint(at, askPlan)];
      for (const point of points) {
        const mine = control?.side === point.kind;
        const d = mine ? control.decisions.get(at.key) : point.recommended;
        if (!d) {
          pending = point;
          break;
        }
        if (mine) calls.push({ key: at.key, over: o, superOver: g.superOver, kind: point.kind, chosen: d, recommended: point.recommended });
        if ("intent" in d) bat = INTENT[d.intent];
        else {
          overs = applyBowler(overs, o, d.bowler, g.superOver);
          if (d.plan) plan = d.plan;
        }
      }
      if (pending) break;
    }
    // Replays use the same random numbers for the same over, so two of them differ by what happened and not by luck.
    if (g.scoreOnly) seq = o * 16;
    const phase = g.superOver ? 2 : phaseOf(o);
    const r = refs[phase]!, G = g.ground;
    const bowler = overs[o]!, bw = sim.players[bowler]!;
    const spin = bw.group !== null && /Spin/.test(bw.group);
    // The ground: the same for every ball of the over.
    const dew = G.dew && g.index === 1 && !g.superOver && o >= 6 ? G.dew : null;
    const wear = G.wear && g.index === 1 && !g.superOver && spin ? G.wear : null;
    const kind = spin ? G.spin : G.pace;
    let gm = G.run[phase]! * kind.run[phase]!, gx = G.wkt[phase]! * kind.wkt[phase]!;
    if (dew) {
      gm *= spin ? dew.spinRun : dew.paceRun;
      gx *= spin ? dew.spinWkt : dew.paceWkt;
    }
    if (wear) {
      gm *= wear.spinRun;
      gx *= wear.spinWkt;
    }
    if (G.wrist && bw.group === "wristSpin") {
      gm *= G.wrist.run;
      gx *= G.wrist.wkt;
    }
    const e = dew ? { wide: extras[phase]!.wide * dew.wide, noBall: extras[phase]!.noBall } : extras[phase]!;
    for (let legal = 0; legal < 6 && !done; ) {
      const rnd = ballRng(g.seed, g.index, seq++);
      const striker = a, nonStriker = b;
      const bt = sim.players[striker]!, hand = squad.get(striker)!.hand;
      let ball: Ball, runs = 0, batRuns = 0, wicket: Wicket | null = null;
      const wasFreeHit = freeHit;

      const u = rnd();
      if (u < e.wide) {
        ball = "wd";
        // Most wides are one run. Some get past the keeper: a bye, or four more.
        const v = rnd();
        runs = v < 0.035 ? 5 : v < 0.11 ? 2 : 1;
      } else {
        const noBall = u < e.wide + e.noBall;
        const edge = bw.group === null ? 0 : (sim.handType[`${hand}|${bw.group}`] ?? 0) + (bt.vs[bw.group] ?? 0) - (bw.to[hand] ?? 0);
        let m = (bt.batRun[phase]! * bw.bowlRun[phase]! + (0.6 * edge) / r.perBall) * gm;
        let x = bt.batWkt[phase]! * bw.bowlWkt[phase]! * gx;
        if (!g.superOver && score.wickets >= 6 && o < 15) {
          m *= 0.93;
          x *= 0.93;
        }
        if (target !== null) {
          const need = (target - score.runs) / Math.max(1, maxBalls - score.balls);
          const push = clamp(need / r.perBall - 1.08, -0.3, 0.7);
          m *= 1 + 0.3 * push;
          x *= 1 + 0.6 * push;
        }
        m *= bat.run;
        x *= bat.wicket;
        if (plan) {
          const p = plan === "variation" && (faced.get(striker) ?? 0) < SET_BATTER ? BOWL_PLAN.variationNew : BOWL_PLAN[plan];
          m *= p.run;
          x *= p.wicket;
        }
        if (!noBall) {
          legal++;
          score.balls++;
        }
        if (!noBall && !wasFreeHit && rnd() < Math.min(0.6, r.w * x)) {
          ball = "W";
          wicket = wicketFor(rnd, { striker, nonStriker, bowler, spin, keeper, fielders: g.fielders });
        } else {
          const t = runTable(phase, m, G.six);
          const v = rnd();
          let k = 0;
          while (k < 5 && v > t[k]!) k++;
          batRuns = RUNS[k]!;
          runs = batRuns + (noBall ? 1 : 0);
          ball = (noBall ? `nb${batRuns || ""}` : batRuns === 0 ? "." : String(batRuns)) as Ball;
          if (!noBall && batRuns === 0 && rnd() < sim.byes * 2) {
            ball = rnd() < 0.88 ? "lb" : "b";
            // Leg byes and byes are mostly singles, but a few run away to the rope.
            const v = rnd();
            runs = v < 0.14 ? 4 : v < 0.24 ? 2 : 1;
          }
        }
        freeHit = noBall;
        faced.set(striker, (faced.get(striker) ?? 0) + 1);
      }

      score.runs += runs;
      const before = made.get(striker) ?? 0;
      made.set(striker, before + batRuns);
      let milestone: string | null = null;
      for (const mark of [50, 100]) if (before < mark && before + batRuns >= mark) milestone = `${nameOf(striker)} reaches ${mark} off ${faced.get(striker)} balls`;
      if (wicket) {
        score.wickets++;
        if (wicket.kind !== "run out") {
          const w = (taken.get(bowler) ?? 0) + 1;
          taken.set(bowler, w);
          if (w === 5) milestone = `Five wickets for ${nameOf(bowler)}`;
        }
        const last = score.wickets >= g.maxWickets || next >= order.length;
        if (last) done = true;
        else {
          if (wicket.out === striker) a = order[next++]!;
          else b = order[next++]!;
        }
      } else {
        const run = ball === "wd" ? (runs === 2 ? 1 : 0) : ball === "lb" || ball === "b" ? runs : batRuns;
        if (run % 2 === 1) [a, b] = [b, a];
      }
      if (target !== null && score.runs >= target) done = true;
      if (score.balls >= maxBalls && legal >= 6) done = true;
      if (legal === 6 && !done) [a, b] = [b, a];

      if (g.scoreOnly) continue;
      const spoken = {
        batter: nameOf(striker), bowler: nameOf(bowler), fielder: wicket?.fielder ? nameOf(wicket.fielder) : null, out: nameOf(wicket?.out ?? striker), spin, ball, runs, wicket, u: rnd(),
        ground: g.at, over: o, chase: g.index === 1,
      };
      balls.push({
        over: o, legal, striker, nonStriker, bowler, ball, runs, batRuns, wicket, freeHit: wasFreeHit,
        score: { ...score }, next: done ? null : [a, b], text: describe(spoken, wicket?.fielder === keeper), milestone,
      });
    }
  }
  return { batting: g.batting, superOver: g.superOver, target, balls, score, complete: done, pending, ...(calls.length ? { calls } : {}) };
}

const other = (s: Side): Side => (s === "champion" ? "challenger" : "champion");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export type Tactics = { decisions: Decision[]; everyBowler: boolean };
/**
 * `tactics` is set when the challenger's calls come from a user. Otherwise both sides play the recommended calls.
 * No `ground` is a neutral one. `scoreOnly` skips the ball-by-ball record, for quick simulations.
 */
export type MatchInput = { seed: Seed; champion: TeamSheet; challenger: TeamSheet; battingFirst: Side; players: Player[]; tactics: Tactics | null; ground?: GroundId | null; scoreOnly?: boolean };

/** Plays the match, or as much of it as the decisions so far allow. The same input always gives the same match. */
export function playMatch({ seed, champion, challenger, battingFirst, players, tactics, ground: at, scoreOnly }: MatchInput): MatchLog {
  const squad: Squad = new Map(players.map((p) => [p.id, p]));
  const ground = conditionsOf(at);
  const names = shortNames(players);
  const sheet = { champion, challenger };
  const decisions = new Map(tactics?.decisions.map((d) => [d.key, d]));
  const innings: InningsLog[] = [];
  let pending: DecisionPoint | null = null;

  const run = (batting: Side, target: number | null, over: { order: string[]; bowlers: string[] } | null) => {
    const field = sheet[other(batting)];
    const { pending: p, ...log } = playInnings({
      seed, index: innings.length, batting, target, squad, names,
      order: over?.order ?? sheet[batting].order, overs: over ? over.bowlers.slice(0, 1) : field.overs, fielders: field.order, keeper: field.keeper,
      candidates: over?.bowlers ?? field.order.filter((id) => squad.get(id)!.bowl !== null),
      maxWickets: over ? 2 : 10, superOver: over !== null,
      control: tactics ? { side: batting === "challenger" ? "bat" : "bowl", decisions, everyBowler: tactics.everyBowler } : null,
      ground, at, scoreOnly,
    });
    innings.push(log);
    pending = p;
    return log;
  };
  const partial = (): MatchLog => ({ innings, result: null, pending });
  const finish = (winner: Side, margin: string): MatchLog => {
    const result: MatchResult = { winner, margin, playerOfMatch: scoreOnly ? "" : bestPlayer(innings, winner) };
    return { innings, result, pending: null };
  };

  const first = run(battingFirst, null, null);
  if (!first.complete) return partial();
  const chaser = other(battingFirst);
  const second = run(chaser, first.score.runs + 1, null);
  if (!second.complete) return partial();

  if (second.score.runs > first.score.runs) {
    const left = OVERS * 6 - second.score.balls;
    return finish(chaser, `${plural(10 - second.score.wickets, "wicket")}${left > 0 ? ` with ${plural(left, "ball")} left` : " off the last ball"}`);
  }
  if (second.score.runs < first.score.runs) return finish(battingFirst, plural(first.score.runs - second.score.runs, "run"));

  // Super Overs until someone wins. The side that chased bats first; dismissed batters and the previous bowler sit out.
  const out = new Set<string>();
  const lastBowler: Partial<Record<Side, string>> = {};
  const superOver = (batting: Side, target: number | null) => {
    const field = other(batting);
    const bowlers = [...new Set(sheet[field].overs)].filter((id) => id !== lastBowler[field]).sort((x, y) => squad.get(y)!.bowlPhase![2]! - squad.get(x)!.bowlPhase![2]!);
    const order = sheet[batting].order.filter((id) => !out.has(id)).sort((x, y) => hitting(squad.get(y)!) - hitting(squad.get(x)!)).slice(0, 3);
    const log = run(batting, target, { order, bowlers });
    for (const b of log.balls) if (b.wicket) out.add(b.wicket.out);
    lastBowler[field] = log.balls[0]?.bowler ?? bowlers[0]!;
    return log;
  };
  let lead: Side = chaser;
  for (;;) {
    const x = superOver(lead, null);
    if (!x.complete) return partial();
    const y = superOver(other(lead), x.score.runs + 1);
    if (!y.complete) return partial();
    if (x.score.runs !== y.score.runs) return finish(x.score.runs > y.score.runs ? lead : other(lead), "Super Over");
    lead = other(lead);
  }
}

/** One first innings with the recommended calls, for measuring how strong a batting side is against a bowling side. */
export function firstInnings(seed: number, batting: Lineup, field: Lineup, players: Player[], ground: GroundId | null = null): InningsScore {
  const squad: Squad = new Map(players.map((p) => [p.id, p]));
  return playInnings({
    seed, index: 0, batting: "challenger", squad, names: new Map(), order: batting.order, overs: field.overs, fielders: field.order, keeper: field.keeper,
    candidates: field.order.filter((id) => squad.get(id)!.bowl !== null), maxWickets: 10, target: null, superOver: false, control: null, scoreOnly: true, ground: conditionsOf(ground),
  }).score;
}

/** The start of every over bowled in the two main innings. */
export function stages(log: MatchLog, sheet: Record<Side, Lineup>): Stage[] {
  const out: Stage[] = [];
  for (const [k, i] of log.innings.filter((x) => !x.superOver).entries()) {
    const faced = new Map<string, number>();
    let last: BallEvent | null = null;
    for (const b of i.balls) {
      if (b.over !== last?.over) {
        out.push({
          innings: k as 0 | 1, over: b.over, faced: new Map(faced),
          score: last ? last.score : { runs: 0, wickets: 0, balls: 0 },
          batters: last ? last.next! : [sheet[i.batting].order[0]!, sheet[i.batting].order[1]!],
        });
      }
      if (b.ball !== "wd") faced.set(b.striker, (faced.get(b.striker) ?? 0) + 1);
      last = b;
    }
  }
  return out;
}

/** Plays the rest of a match from one stage, with the recommended calls. Null is a tie. `firstTotal` is only needed in the second innings. */
export function playOn(seed: number, x: { champion: Lineup; challenger: Lineup; battingFirst: Side; squad: Map<string, Player>; ground?: GroundId | null }, stage: Stage, firstTotal: number): Side | null {
  const ground = conditionsOf(x.ground);
  const run = (index: number, batting: Side, target: number | null, from?: Stage) => {
    const field = x[other(batting)];
    return playInnings({
      seed, index, batting, target, from, squad: x.squad, names: new Map(), order: x[batting].order, overs: field.overs, fielders: field.order, keeper: field.keeper,
      candidates: field.order.filter((id) => x.squad.get(id)!.bowl !== null), maxWickets: 10, superOver: false, control: null, scoreOnly: true, ground,
    }).score.runs;
  };
  const chaser = other(x.battingFirst);
  const first = stage.innings === 0 ? run(0, x.battingFirst, null, stage) : firstTotal;
  const second = run(1, chaser, first + 1, stage.innings === 1 ? stage : undefined);
  return second === first ? null : second > first ? chaser : x.battingFirst;
}

/** The same match with every remaining call made for the user. */
export function playOut(input: MatchInput): { log: MatchLog; tactics: Tactics | null } {
  let tactics = input.tactics;
  for (;;) {
    const log = playMatch({ ...input, tactics });
    if (!log.pending || !tactics) return { log, tactics };
    tactics = { ...tactics, decisions: [...tactics.decisions, log.pending.recommended] };
  }
}

function bestPlayer(innings: InningsLog[], winner: Side): string {
  const points = new Map<string, number>();
  const add = (id: string, n: number) => points.set(id, (points.get(id) ?? 0) + n);
  for (const i of innings) {
    for (const b of i.balls) {
      add(b.striker, b.batRuns + (b.batRuns - (b.ball === "wd" ? 0 : 1.4)) * 0.5);
      add(b.bowler, (b.ball === "wd" || b.ball.startsWith("nb") ? 0 : 1.4) - (b.ball === "b" || b.ball === "lb" ? 0 : b.runs) * 0.9 + (b.wicket && b.wicket.kind !== "run out" ? 22 : 0));
    }
  }
  // Nearly always someone from the winning side, unless a loser was far better.
  const winners = new Set(innings.flatMap((i) => i.balls.flatMap((b) => (i.batting === winner ? [b.striker] : [b.bowler]))));
  return [...points].map(([id, n]) => [id, n + (winners.has(id) ? 35 : 0)] as const).sort((a, b) => b[1] - a[1])[0]![0];
}
