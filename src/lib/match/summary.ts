import { formatOvers, type BallEvent, type InningsLog, type InningsScore, type Wicket } from "@/lib/types";

export type BatLine = { id: string; runs: number; balls: number; fours: number; sixes: number; wicket: (Wicket & { bowler: string }) | null; atCrease: boolean };
export type BowlLine = { id: string; balls: number; runs: number; wickets: number; dots: number; maidens: number };
export type Extras = { total: number; b: number; lb: number; w: number; nb: number };
export type Card = {
  batting: BatLine[];
  bowling: BowlLine[];
  yetToBat: string[];
  extras: Extras;
  score: InningsScore;
  falls: { id: string; runs: number; wickets: number; balls: number }[];
};

/** Scorecard after these balls. `order` is the batting order. */
export function scorecard(balls: BallEvent[], order: string[]): Card {
  const bat = new Map<string, BatLine>();
  const bowl = new Map<string, BowlLine>();
  const falls: Card["falls"] = [];
  const extras: Extras = { total: 0, b: 0, lb: 0, w: 0, nb: 0 };
  // Runs the bowler gave away in the over being bowled, to spot maidens.
  let over = { at: -1, bowler: "", legal: 0, conceded: 0 };
  const endOver = () => {
    if (over.legal === 6 && over.conceded === 0) bowl.get(over.bowler)!.maidens++;
  };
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
    const extra = b.runs - b.batRuns;
    extras.total += extra;
    if (b.ball === "wd") extras.w += extra;
    else if (b.ball.startsWith("nb")) extras.nb += extra;
    else if (b.ball === "b") extras.b += extra;
    else if (b.ball === "lb") extras.lb += extra;
    const w = bowl.get(b.bowler) ?? { id: b.bowler, balls: 0, runs: 0, wickets: 0, dots: 0, maidens: 0 };
    bowl.set(b.bowler, w);
    const bye = b.ball === "b" || b.ball === "lb";
    if (b.over !== over.at) {
      endOver();
      over = { at: b.over, bowler: b.bowler, legal: 0, conceded: 0 };
    }
    if (b.ball !== "wd" && !b.ball.startsWith("nb")) {
      w.balls++;
      over.legal++;
    }
    w.runs += bye ? 0 : b.runs;
    over.conceded += bye ? 0 : b.runs;
    if (b.ball === "." || b.ball === "W" || bye) w.dots++;
    if (b.wicket) {
      batter(b.wicket.out).wicket = { ...b.wicket, bowler: b.bowler };
      if (b.wicket.kind !== "run out") w.wickets++;
      falls.push({ id: b.wicket.out, runs: b.score.runs, wickets: b.score.wickets, balls: b.score.balls });
    }
  }
  endOver();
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

/** Who bowled each over, its runs and wickets, and the score at the end of it. */
export function overTotals(balls: BallEvent[]): { over: number; bowler: string; runs: number; wickets: number; total: number; score: InningsScore; done: boolean }[] {
  const out: ReturnType<typeof overTotals> = [];
  for (const b of balls) {
    const o = (out[b.over] ??= { over: b.over, bowler: b.bowler, runs: 0, wickets: 0, total: 0, score: b.score, done: false });
    o.runs += b.runs;
    if (b.wicket) o.wickets++;
    o.total = b.score.runs;
    o.score = b.score;
    o.done = b.legal === 6 || b.next === null;
  }
  return out;
}

/** "171" when all out, otherwise "181/9". */
export const scoreText = (s: InningsScore) => `${s.runs}${s.wickets === 10 ? "" : `/${s.wickets}`}`;
/** "171 all out" or "181/9". */
export const scoreLine = (s: InningsScore) => (s.wickets === 10 ? `${s.runs} all out` : `${s.runs}/${s.wickets}`);
/** "171 all out (19.4 ov)" or "181/9 (20 ov)". */
export const inningsLine = (s: InningsScore) => `${scoreLine(s)} (${formatOvers(s.balls)} ov)`;
/** "5 runs", "1 run". */
export const runsText = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
/** "Narine 4-0-24-2". */
export const spell = (b: BowlLine) => `${formatOvers(b.balls)}-${b.maidens}-${b.runs}-${b.wickets}`;
/** Strike rate, "–" before a ball is faced. */
export const strikeRate = (runs: number, balls: number) => (balls ? ((100 * runs) / balls).toFixed(1) : "–");

/** Top scorer and best bowler of an innings. */
export function performers(i: InningsLog, order: string[]) {
  const c = scorecard(i.balls, order);
  return {
    batters: [...c.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, 2),
    bowlers: [...c.bowling].sort((a, b) => b.wickets - a.wickets || a.runs / Math.max(1, a.balls) - b.runs / Math.max(1, b.balls)).slice(0, 2),
  };
}

/** What the player of the match did, leading with what won it: "5/20", "71 (34)", or "71 (34) and 2/18". Single figures with the bat are left out. */
export function heroLine(innings: InningsLog[], orderOf: (i: InningsLog) => string[], id: string): string {
  const cards = innings.filter((i) => !i.superOver).map((i) => scorecard(i.balls, orderOf(i)));
  const bat = cards.flatMap((c) => c.batting).find((b) => b.id === id && b.balls > 0);
  const bowl = cards.flatMap((c) => c.bowling).find((b) => b.id === id);
  const batText = bat ? `${bat.runs} (${bat.balls})` : null;
  const bowlText = bowl ? figures(bowl) : null;
  const bowlFirst = bowl !== undefined && bowl.wickets * 20 >= (bat?.runs ?? 0);
  const lead = bowlFirst ? bowlText : batText ?? bowlText;
  const extra = bowlFirst ? (bat && bat.runs >= 20 ? batText : null) : bowl && bowl.wickets > 0 ? bowlText : null;
  return [lead, extra].filter(Boolean).join(" and ");
}

/** The match's top scorer and best bowler, for the share card: "Gayle 71 (34) · Narine 5/20". */
export function matchStars(innings: InningsLog[], orderOf: (i: InningsLog) => string[], nameOf: (id: string) => string): string {
  const cards = innings.filter((i) => !i.superOver).map((i) => scorecard(i.balls, orderOf(i)));
  const bat = cards.flatMap((c) => c.batting).sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowl = cards.flatMap((c) => c.bowling).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return [bat && bat.balls > 0 ? `${nameOf(bat.id)} ${bat.runs} (${bat.balls})` : null, bowl ? `${nameOf(bowl.id)} ${figures(bowl)}` : null].filter(Boolean).join(" · ");
}
