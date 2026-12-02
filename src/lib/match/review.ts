import { PHASES, autoLineup, phaseOf } from "@/lib/rules/lineup";
import { RULES, tally } from "@/lib/rules/team";
import { formatPrice, type InningsLog, type Lineup, type LossReview, type Match, type MatchLog, type Player, type ReviewArea, type ReviewAreaId, type Side } from "@/lib/types";
import { firstInnings, playMatch, type MatchInput } from "./engine";

type Area = { id: ReviewAreaId; name: string; part: "bat"; from: number; to: number } | { id: ReviewAreaId; name: string; part: "bowl"; phase: number };
/** Every part of a team the engine models. `from` and `to` are 0-based batting slots. */
export const AREAS: Area[] = [
  { id: "top", name: "Top order", part: "bat", from: 0, to: 3 },
  { id: "middle", name: "Middle order", part: "bat", from: 3, to: 7 },
  { id: "lower", name: "Lower order", part: "bat", from: 7, to: 11 },
  { id: "powerplay", name: "Powerplay bowling", part: "bowl", phase: 0 },
  { id: "middleOvers", name: "Middle-overs bowling", part: "bowl", phase: 1 },
  { id: "death", name: "Death bowling", part: "bowl", phase: 2 },
];
export const areaName = (id: ReviewAreaId) => AREAS.find((a) => a.id === id)!.name;

const INNINGS = 600;
const MATCHES = 800;
/** Smaller differences than this are within the noise of the replays. */
export const CLEAR = 4;

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

/** Who bowled each over, which in a tactical match can differ from the plan. */
function bowled(log: MatchLog, side: Side, planned: string[]): string[] {
  const overs = [...planned];
  for (const i of log.innings) if (!i.superOver && i.batting !== side) for (const b of i.balls) overs[b.over] = b.bowler;
  return overs;
}

/** The loser's team with one part taken from the winner's. */
function swap(a: Area, mine: Lineup, theirs: Lineup): Lineup {
  return a.part === "bat"
    ? { ...mine, order: mine.order.map((id, k) => (k >= a.from && k < a.to ? theirs.order[k]! : id)) }
    : { ...mine, overs: mine.overs.map((id, o) => (phaseOf(o) === a.phase ? theirs.overs[o]! : id)) };
}

function ratings(a: Area, l: Lineup, squad: Map<string, Player>) {
  return a.part === "bat"
    ? l.order.slice(a.from, a.to).map((id) => ({ id, rating: squad.get(id)!.bat }))
    : l.overs.slice(PHASES[a.phase]!.from, PHASES[a.phase]!.to).map((id) => ({ id, rating: squad.get(id)!.bowlPhase![a.phase]! }));
}

/**
 * Replays the two teams to find what cost the challenger the match. The same teams always give the same answer.
 * `pause` is awaited often so a screen can stay responsive.
 */
export async function reviewLoss(input: MatchInput, log: MatchLog, pause: () => Promise<unknown>): Promise<LossReview> {
  const { players } = input;
  const squad = new Map(players.map((p) => [p.id, p]));
  const mine: Lineup = { order: input.challenger.order, overs: bowled(log, "challenger", input.challenger.overs) };
  const theirs: Lineup = { order: input.champion.order, overs: bowled(log, "champion", input.champion.overs) };
  const xi = mine.order.map((id) => squad.get(id)!);

  // The same seeds are used for every comparison, so luck largely cancels out.
  const innings = async (batting: Lineup, field: Lineup) => {
    let runs = 0;
    for (let k = 0; k < INNINGS; k++) {
      if (k % 40 === 0) await pause();
      runs += firstInnings(k * 13 + 5, batting, field, players).runs;
    }
    return runs / INNINGS;
  };
  let wins = 0;
  for (let k = 0; k < MATCHES; k++) {
    if (k % 20 === 0) await pause();
    const battingFirst: Side = k % 2 ? "champion" : "challenger";
    const played = playMatch({ seed: k * 17 + 3, players, battingFirst, tactics: null, champion: { name: "", ...theirs }, challenger: { name: "", ...mine } });
    if (played.result!.winner === "challenger") wins++;
  }

  const scored = await innings(mine, theirs);
  const conceded = await innings(theirs, mine);
  const areas: ReviewArea[] = [];
  for (const a of AREAS) {
    const l = swap(a, mine, theirs);
    const runs = a.part === "bat" ? scored - (await innings(l, theirs)) : (await innings(theirs, l)) - conceded;
    const own = ratings(a, mine, squad);
    areas.push({
      id: a.id, runs: Math.round(runs), yours: Math.round(mean(own.map((x) => x.rating))), theirs: Math.round(mean(ratings(a, theirs, squad).map((x) => x.rating))),
      weakest: own.reduce((x, y) => (y.rating < x.rating ? y : x)),
    });
  }
  const auto = autoLineup(xi);
  const first = log.innings[0]!;
  return {
    winChance: wins / MATCHES,
    par: { side: first.batting, made: first.score.runs, usual: Math.round(first.batting === "challenger" ? scored : conceded) },
    areas,
    lineup: {
      batting: Math.round((await innings({ ...mine, order: auto.order }, theirs)) - scored),
      bowling: Math.round(conceded - (await innings(theirs, { ...mine, overs: auto.overs }))),
    },
    unspent: tally(xi).left,
  };
}

const runsText = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;

export function verdict(r: LossReview, opponent: string): { title: string; text: string } {
  const n = Math.round(r.winChance * 100);
  const odds = `Your XI would win ${n < 1 ? "fewer than 1 in 100 matches" : n > 99 ? "nearly every match" : `about ${n} in 100 matches`} against this one.`;
  const title = n < 20 ? `${opponent} had a far stronger team` : n < 40 ? `${opponent} had the stronger team` : n < 47 ? `${opponent} had a slight edge` : n <= 53 ? "The teams were even" : "You had the better team";
  return { title, text: `${odds}${n >= 47 ? " This match went against you on the day." : ""}` };
}

/** Whether the first innings was lucky or not. */
export function parText(r: LossReview, opponent: string): string {
  const { side, made, usual } = r.par;
  const gap = made - usual;
  if (side === "challenger") {
    const usually = `You made ${made} batting first. This XI usually makes about ${usual} against their bowling`;
    return Math.abs(gap) < 12 ? `${usually}, so that was a normal score.` : gap > 0 ? `${usually}, so you batted ${gap} better than expected and still lost.` : `${usually}, so you fell ${-gap} short.`;
  }
  const usually = `${opponent} made ${made} batting first. They usually make about ${usual} against your bowling`;
  return Math.abs(gap) < 12 ? `${usually}, so that was a normal score.` : gap > 0 ? `${usually}, so they got ${gap} more than expected.` : `${usually}, so you kept them ${-gap} below that. The chase is where it went wrong.`;
}

export type Fix = { title: string; text: string };

/** What to change, most costly first. */
export function fixes(r: LossReview, nameOf: (id: string) => string): Fix[] {
  const out: Fix[] = [];
  if (r.unspent >= 5) out.push({ title: "Spend more of your budget", text: `You left ${formatPrice(r.unspent)} of ${formatPrice(RULES.budget)} unused.` });
  const weak = r.areas.filter((a) => a.runs <= -CLEAR).sort((a, b) => a.runs - b.runs).slice(0, 2);
  for (const a of weak) {
    const bat = AREAS.find((x) => x.id === a.id)!.part === "bat";
    out.push({
      title: `Strengthen your ${areaName(a.id).toLowerCase()}`,
      text: `It ${bat ? "scores" : "concedes"} about ${-a.runs} ${bat ? "fewer" : "more"} runs a match than theirs would. Lowest rated: ${nameOf(a.weakest.id)}, ${a.weakest.rating}.`,
    });
  }
  if (r.lineup.batting >= CLEAR) out.push({ title: "Change your batting order", text: `Auto-arrange would add about ${runsText(r.lineup.batting)} a match.` });
  if (r.lineup.bowling >= CLEAR) out.push({ title: "Change your bowling plan", text: `Auto-arrange would save about ${runsText(r.lineup.bowling)} a match.` });
  if (!out.length) out.push({ title: "No clear weakness", text: r.winChance >= 0.45 ? "No part of your XI is clearly behind theirs, so luck decided this one." : "You’re a little behind in several places rather than badly behind in one." });
  return out;
}

export type PhaseLine = { name: string; yours: PhaseScore; theirs: PhaseScore };
export type PhaseScore = { runs: number; wickets: number; balls: number };

const phaseScores = (i: InningsLog): PhaseScore[] => PHASES.map((_, p) => {
  const balls = i.balls.filter((b) => phaseOf(b.over) === p);
  return { runs: balls.reduce((s, b) => s + b.runs, 0), wickets: balls.filter((b) => b.wicket).length, balls: balls.filter((b) => b.ball !== "wd" && !b.ball.startsWith("nb")).length };
});

/** Runs a wicket costs the batting side in each phase, measured for the ratings (pipeline/config.ts). */
const WICKET_COST = [8.9, 6, 2];

/** Each phase side by side, and the one the challenger lost most by, if any stands out. */
export function phases(match: Match): { lines: PhaseLine[]; worst: number | null } {
  const main = match.log!.innings.filter((i) => !i.superOver);
  const of = (s: Side) => main.find((i) => i.batting === s)!;
  const yours = phaseScores(of("challenger")), theirs = phaseScores(of("champion"));
  const chased = main[1]!.batting === "champion" && main[1]!.score.runs > main[0]!.score.runs;
  const swings = PHASES.map((_, p) => {
    const y = yours[p]!, t = theirs[p]!;
    // A won chase stops early, so compare only as many balls as they needed.
    const part = chased && t.balls < y.balls ? t.balls / y.balls : 1;
    return t.runs - y.runs * part + WICKET_COST[p]! * (y.wickets * part - t.wickets);
  });
  const top = swings.indexOf(Math.max(...swings));
  return { lines: PHASES.map((x, p) => ({ name: x.name, yours: yours[p]!, theirs: theirs[p]! })), worst: swings[top]! >= 8 ? top : null };
}
