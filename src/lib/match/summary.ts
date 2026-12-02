import { formatOvers, type BallEvent, type InningsLog, type InningsScore, type Wicket } from "@/lib/types";

export type BatLine = { id: string; runs: number; balls: number; fours: number; sixes: number; wicket: (Wicket & { bowler: string }) | null; atCrease: boolean };
export type BowlLine = { id: string; balls: number; runs: number; wickets: number; dots: number };
export type Card = {
  batting: BatLine[];
  bowling: BowlLine[];
  yetToBat: string[];
  extras: number;
  score: InningsScore;
  falls: { id: string; runs: number; wickets: number; balls: number }[];
};

/** Scorecard after these balls. `order` is the batting order. */
export function scorecard(balls: BallEvent[], order: string[]): Card {
  const bat = new Map<string, BatLine>();
  const bowl = new Map<string, BowlLine>();
  const falls: Card["falls"] = [];
  let extras = 0;
  const batter = (id: string) => {
    const x = bat.get(id) ?? { id, runs: 0, balls: 0, fours: 0, sixes: 0, wicket: null, atCrease: false };
    bat.set(id, x);
    return x;
  };
  for (const b of balls) {
    const s = batter(b.striker);
    batter(b.nonStriker);
    s.runs += b.batRuns;
    if (b.ball !== "wd") s.balls++;
    if (b.batRuns === 4) s.fours++;
    if (b.batRuns === 6) s.sixes++;
    extras += b.runs - b.batRuns;
    const w = bowl.get(b.bowler) ?? { id: b.bowler, balls: 0, runs: 0, wickets: 0, dots: 0 };
    bowl.set(b.bowler, w);
    const bye = b.ball === "b" || b.ball === "lb";
    if (b.ball !== "wd" && !b.ball.startsWith("nb")) w.balls++;
    w.runs += bye ? 0 : b.runs;
    if (b.ball === "." || b.ball === "W" || bye) w.dots++;
    if (b.wicket) {
      batter(b.wicket.out).wicket = { ...b.wicket, bowler: b.bowler };
      if (b.wicket.kind !== "run out") w.wickets++;
      falls.push({ id: b.wicket.out, runs: b.score.runs, wickets: b.score.wickets, balls: b.score.balls });
    }
  }
  const last = balls.at(-1);
  const now = last ? (last.next ?? [last.striker, last.nonStriker].filter((id) => id !== last.wicket?.out)) : order.slice(0, 2);
  for (const id of now) batter(id).atCrease = true;
  return {
    batting: [...bat.values()].sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id)),
    bowling: [...bowl.values()],
    yetToBat: order.filter((id) => !bat.has(id)),
    extras,
    score: last?.score ?? { runs: 0, wickets: 0, balls: 0 },
    falls,
  };
}

export function howOut(w: BatLine["wicket"], nameOf: (id: string) => string): string {
  if (!w) return "not out";
  if (w.kind === "run out") return `run out (${nameOf(w.fielder!)})`;
  if (w.kind === "bowled") return `b ${nameOf(w.bowler)}`;
  if (w.kind === "lbw") return `lbw b ${nameOf(w.bowler)}`;
  if (w.kind === "stumped") return `st ${nameOf(w.fielder!)} b ${nameOf(w.bowler)}`;
  return w.fielder === w.bowler ? `c & b ${nameOf(w.bowler)}` : `c ${nameOf(w.fielder!)} b ${nameOf(w.bowler)}`;
}

export const figures = (b: BowlLine) => `${b.wickets}/${b.runs}`;
export const bowlOvers = (b: BowlLine) => formatOvers(b.balls);

/** Runs and wickets in each over, and the total at the end of it. */
export function overTotals(balls: BallEvent[]): { over: number; runs: number; wickets: number; total: number; done: boolean }[] {
  const out: ReturnType<typeof overTotals> = [];
  for (const b of balls) {
    const o = (out[b.over] ??= { over: b.over, runs: 0, wickets: 0, total: 0, done: false });
    o.runs += b.runs;
    if (b.wicket) o.wickets++;
    o.total = b.score.runs;
    o.done = b.legal === 6 || b.next === null;
  }
  return out;
}

const scoreText = (s: InningsScore) => `${s.runs}${s.wickets === 10 ? "" : `/${s.wickets}`}`;
export { scoreText };

/** Top scorer and best bowler of an innings. */
export function performers(i: InningsLog, order: string[]) {
  const c = scorecard(i.balls, order);
  return {
    batters: [...c.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, 2),
    bowlers: [...c.bowling].sort((a, b) => b.wickets - a.wickets || a.runs / Math.max(1, a.balls) - b.runs / Math.max(1, b.balls)).slice(0, 2),
  };
}
