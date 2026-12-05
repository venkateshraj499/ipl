import { possessive } from "@/lib/names";
import { PHASES, autoLineup, phaseOf } from "@/lib/rules/lineup";
import { RULES, tally } from "@/lib/rules/team";
import { formatPrice, type BallEvent, type ChancePoint, type InningsLog, type Lineup, type Match, type MatchLog, type MatchReview, type Player, type ReviewArea, type ReviewAreaId, type Side } from "@/lib/types";
import { firstInnings, playOn, stages, type MatchInput, type Stage } from "./engine";
import { scorecard } from "./summary";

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
/** From the start of each over. */
const REPLAYS = 200;
/** Smaller differences than this are within the noise of the replays. */
export const CLEAR = 4;

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

/** Who bowled each over, which in a tactical match can differ from the plan. */
function bowled(log: MatchLog, side: Side, planned: string[]): string[] {
  const overs = [...planned];
  for (const i of log.innings) if (!i.superOver && i.batting !== side) for (const b of i.balls) overs[b.over] = b.bowler;
  return overs;
}

/** The challenger's team with one part taken from the champion's. */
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

/** The average rating of each part of a lineup, as the plan stands. */
export const onPaper = (l: Lineup, squad: Map<string, Player>) =>
  AREAS.map((a) => ({ id: a.id, name: a.name, rating: Math.round(mean(ratings(a, l, squad).map((x) => x.rating))) }));

/**
 * Replays a finished match to find what decided it. The same match always gives the same answer.
 * `pause` is awaited often so a screen can stay responsive.
 */
export async function reviewMatch(input: MatchInput, log: MatchLog, pause: () => Promise<unknown>): Promise<MatchReview> {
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
      runs += firstInnings(k * 13 + 5, batting, field, players, input.ground ?? null).runs;
    }
    return runs / INNINGS;
  };
  const teams = { champion: theirs, challenger: mine, battingFirst: log.innings[0]!.batting, squad, ground: input.ground ?? null };
  const total = log.innings[0]!.score.runs;
  const chanceAt = async (stage: Stage, n: number) => {
    let won = 0;
    for (let k = 0; k < n; k++) {
      if (k % 20 === 0) await pause();
      const winner = playOn(k * 19 + 11, teams, stage, total);
      won += winner === null ? 0.5 : winner === "challenger" ? 1 : 0;
    }
    return won / n;
  };
  const chances: ChancePoint[] = [];
  for (const s of stages(log, { champion: theirs, challenger: mine })) chances.push({ innings: s.innings, over: s.over, chance: await chanceAt(s, chances.length ? REPLAYS : MATCHES) });
  const second = log.innings[1]!;
  const tied = log.innings.length > 2;
  const result = log.result!.winner === "challenger" ? 1 : 0;
  chances.push({ innings: 1, over: second.score.balls / 6, chance: tied ? 0.5 : result });
  if (tied) chances.push({ innings: 2, over: 0, chance: result });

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
    winChance: chances[0]!.chance,
    chances,
    par: { side: first.batting, made: first.score.runs, usual: Math.round(first.batting === "challenger" ? scored : conceded) },
    areas,
    lineup: {
      batting: Math.round((await innings({ ...mine, order: auto.order }, theirs)) - scored),
      bowling: Math.round(conceded - (await innings(theirs, { ...mine, overs: auto.overs }))),
    },
    unspent: tally(xi).left,
  };
}

export const percent = (p: number) => (p > 0 && p < 0.01 ? "under 1%" : p < 1 && p > 0.99 ? "over 99%" : `${Math.round(p * 100)}%`);

/** How the teams compare, in a few words. */
export function verdict(r: MatchReview, opponent: string, won: boolean): string {
  const n = Math.round(r.winChance * 100);
  if (n > 53) return "You had the better team";
  if (n >= 47) return "The teams were even";
  if (won) return n < 20 ? "You beat a far stronger team" : n < 40 ? "You beat a stronger team" : "You beat a slightly stronger team";
  return n < 20 ? `${opponent} had a far stronger team` : n < 40 ? `${opponent} had the stronger team` : `${opponent} had a slight edge`;
}

/** Whether the result was the likely one. */
export function luckText(r: MatchReview, won: boolean): string {
  const n = Math.round(r.winChance * 100);
  const odds = `Your XI wins ${n < 1 ? "fewer than 1 in 100 matches" : n > 99 ? "nearly every match" : `about ${n} in 100 matches`} against this one`;
  if (n >= 47 && n <= 53) return `${odds}, so it could have gone either way.`;
  if (won) return `${odds}, ${n > 53 ? "so this was the likely result." : n < 20 ? "so you beat long odds." : "so you beat the odds."}`;
  return `${odds}, ${n > 53 ? "so you were unlucky." : "so this was the likely result."}`;
}

/** Whether the first innings was lucky or not. */
export function parText(r: MatchReview, opponent: string, won: boolean): string {
  const { side, made, usual } = r.par;
  const gap = made - usual;
  const mine = side === "challenger";
  const usually = mine ? `You made ${made} batting first. This XI usually makes about ${usual} against their bowling` : `${opponent} made ${made} batting first. They usually make about ${usual} against your bowling`;
  if (Math.abs(gap) < 12) return `${usually}, so that was a normal score.`;
  if (mine) return gap > 0 ? `${usually}, so you batted ${gap} better than expected${won ? "." : " and still lost."}` : `${usually}, so you fell ${-gap} short${won ? ", and your bowling won it." : "."}`;
  return gap > 0 ? `${usually}, so they got ${gap} more than expected${won ? ", and you still chased it." : "."}` : `${usually}, so you kept them ${-gap} below that.${won ? "" : " The chase is where it went wrong."}`;
}

/** A stretch of up to three overs that changed who was likely to win. `from` and `to` are positions in the list of chances. */
export type Moment = { from: number; to: number; before: number; after: number };
/** A smaller change than this could be noise in the replays. */
const SWING = 0.15;
/** A longer stretch has to change the match this much more to be chosen over a shorter one. */
const LONGER = 0.04;

/** The biggest moments in the order they happened, and which one of them went the winner's way most. */
export function moments(chances: ChancePoint[]): { list: Moment[]; turning: Moment | null } {
  const found: (Moment & { weight: number })[] = [];
  for (let from = 0; from < chances.length - 1; from++) {
    for (let to = from + 1; to < chances.length && to - from <= 3; to++) {
      if (chances[to - 1]!.innings !== chances[from]!.innings) break;
      const before = chances[from]!.chance, after = chances[to]!.chance, swing = Math.abs(after - before);
      if (swing >= SWING) found.push({ from, to, before, after, weight: swing - LONGER * (to - from - 1) });
    }
  }
  found.sort((a, b) => b.weight - a.weight);
  const up = chances.at(-1)!.chance === 1;
  const turning = found.find((m) => m.after > m.before === up) ?? null;
  const list: Moment[] = turning ? [turning] : [];
  for (const m of found) if (list.length < 3 && list.every((x) => m.to <= x.from || m.from >= x.to)) list.push(m);
  const plain = ({ from, to, before, after }: Moment): Moment => ({ from, to, before, after });
  const sorted = list.sort((a, b) => a.from - b.from).map(plain);
  return { list: sorted, turning: turning && sorted.find((m) => m.from === turning.from)! };
}

const listed = (x: string[]) => (x.length < 2 ? x.join() : `${x.slice(0, -1).join(", ")} and ${x.at(-1)!}`);
const runsText = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
const most = (balls: BallEvent[], key: (b: BallEvent) => string, n: (b: BallEvent) => number) => {
  const t = new Map<string, number>();
  for (const b of balls) t.set(key(b), (t.get(key(b)) ?? 0) + n(b));
  return [...t].sort((a, b) => b[1] - a[1])[0]!;
};

/** When a moment was and what happened in it, from the scorecard alone. */
export function momentText(m: Moment, chances: ChancePoint[], match: Match, nameOf: (id: string) => string): { when: string; what: string; chance: string } {
  const up = m.after > m.before;
  const chance = `Your chance of winning ${up ? "rose" : "fell"} from ${percent(m.before)} to ${percent(m.after)}.`;
  const start = chances[m.from]!;
  const log = match.log!;
  if (chances[m.to]!.innings === 2) {
    const so = log.innings.filter((i) => i.superOver).slice(-2);
    const said = so.map((i) => `${i.batting === "challenger" ? "you" : match.champion.name} made ${i.score.runs}/${i.score.wickets}`).join(", ");
    const what = `Scores were level after 20 overs each. In the Super Over, ${said}.`;
    return { when: "The Super Over", what, chance };
  }
  const innings = log.innings[start.innings]!;
  const mine = innings.batting === "challenger";
  const who = mine ? "You" : match.champion.name;
  const first = start.over, last = chances[m.to - 1]!.over;
  const part = `${mine ? "your" : possessive(who)} ${innings.target === null ? "innings" : "chase"}`;
  const when = first === last ? `Over ${first + 1} of ${part}` : `Overs ${first + 1} to ${last + 1} of ${part}`;
  const balls = innings.balls.filter((b) => b.over >= first && b.over <= last);
  const runs = balls.reduce((n, b) => n + b.runs, 0);
  const wickets = balls.filter((b) => b.wicket);
  const before = innings.balls.filter((b) => b.over < first).at(-1)?.score ?? { runs: 0, wickets: 0, balls: 0 };
  const left = 10 - before.wickets;
  const need = innings.target === null || first === 0 ? "" : `${who} needed ${innings.target - before.runs} off ${120 - before.balls} with ${left} ${left === 1 ? "wicket" : "wickets"} left. `;
  // The team has just been named.
  const they = need && !mine ? "They" : who;
  // Under 7 an over is slow.
  const slow = runs < 7 * (last - first + 1);
  // Did it go the batting side's way?
  if (up === mine) {
    const [id, made] = most(balls, (b) => b.striker, (b) => b.batRuns);
    const faced = balls.filter((b) => b.striker === id && b.ball !== "wd").length;
    const star = made * 2 >= runs ? `, with ${nameOf(id)} hitting ${made} off ${faced}` : "";
    return { when, chance, what: `${need}${they} made ${runsText(runs)}${wickets.length ? ` for ${wickets.length} ${wickets.length === 1 ? "wicket" : "wickets"}` : " without losing a wicket"}${star}.` };
  }
  if (wickets.length === 0) return { when, chance, what: `${need}${first === last ? (runs === 0 ? `${nameOf(balls[0]!.bowler)} gave nothing away` : `${nameOf(balls[0]!.bowler)} gave away ${slow ? "only " : ""}${runsText(runs)}`) : `${they} made ${slow ? "only " : ""}${runsText(runs)}`}.` };
  const outs = wickets.map((b) => nameOf(b.wicket!.out));
  if (wickets.length === 1) return { when, chance, what: `${need}${they} lost ${outs[0]!} ${wickets[0]!.wicket!.kind === "run out" ? "to a run out" : `to ${nameOf(wickets[0]!.bowler)}`} and made ${runs === 0 ? "nothing" : `${slow ? "only " : ""}${runsText(runs)}`}.` };
  const [bowler, taken] = most(wickets, (b) => b.bowler, (b) => (b.wicket!.kind === "run out" ? 0 : 1));
  const share = taken > 1 ? (taken === wickets.length ? `, ${taken === 2 ? "both" : "all"} to ${nameOf(bowler)}` : `, ${taken} of them to ${nameOf(bowler)}`) : "";
  return { when, chance, what: `${need}${they} lost ${wickets.length > 3 ? `${wickets.length} wickets` : listed(outs)} for ${runsText(runs)}${share}.` };
}

export type SummaryLine = { label: string; text: string };
/** The match explained in three lines. */
export function summary(r: MatchReview, match: Match, nameOf: (id: string) => string): SummaryLine[] {
  const won = match.log!.result!.winner === "challenger";
  const { turning } = moments(r.chances);
  const ranked = [...r.areas].sort((a, b) => (won ? b.runs - a.runs : a.runs - b.runs));
  const gap = ranked[0]!;
  const clear = won ? gap.runs >= CLEAR : gap.runs <= -CLEAR;
  const bat = AREAS.find((x) => x.id === gap.id)!.part === "bat";
  const n = Math.abs(gap.runs);
  const name = areaName(gap.id).toLowerCase();
  const area: SummaryLine = won
    ? { label: "What won it", text: `${starText(match, nameOf)}${clear ? `Your ${name} ${bat ? "scores" : "saves"} about ${n} more runs a match than theirs would.` : "On paper, no part of your XI is clearly better than theirs."}` }
    : { label: "Biggest gap", text: clear ? `Your ${name}. It ${bat ? "scores" : "concedes"} about ${n} ${bat ? "fewer" : "more"} runs a match than theirs would. The lowest rated there is ${nameOf(gap.weakest.id)}, ${gap.weakest.rating}.` : "No part of your XI was clearly behind theirs." };
  const t = turning && momentText(turning, r.chances, match, nameOf);
  return [
    { label: "Turning point", text: t ? `${t.when}. ${t.what} ${t.chance}` : slideText(r, match, won) },
    area,
    { label: "Was it luck?", text: `${luckText(r, won)} ${parText(r, match.champion.name, won)}` },
  ];
}

/** The player of the match, if they were on the challenger's side. */
function starText(match: Match, nameOf: (id: string) => string): string {
  const id = match.log!.result!.playerOfMatch;
  if (!match.challenger.order.includes(id)) return "";
  const cards = match.log!.innings.filter((i) => !i.superOver).map((i) => scorecard(i.balls, match[i.batting].order));
  const bat = cards.flatMap((c) => c.batting).find((x) => x.id === id && x.runs >= 15);
  const bowl = cards.flatMap((c) => c.bowling).find((x) => x.id === id);
  const did = [bat && `${bat.runs} off ${bat.balls}`, bowl && (bowl.wickets > 0 || !bat) && `${bowl.wickets}/${bowl.runs}`].filter(Boolean);
  return `${nameOf(id)}${did.length ? `, with ${did.join(" and ")}` : ""}, was player of the match. `;
}

/** For a match that slipped away without one big moment. */
function slideText(r: MatchReview, match: Match, won: boolean): string {
  const { lines, key } = phases(match);
  const most = (won ? Math.min : Math.max)(...r.chances.map((c) => c.chance));
  const text = `No single moment decided it. Your chance never ${won ? "fell below" : "rose above"} ${percent(most)}.`;
  if (key === null) return text;
  const { name, yours, theirs } = lines[key]!;
  return `${text} The ${name.toLowerCase()} ${name.endsWith("s") ? "were" : "was"} the biggest difference: you made ${yours.runs}/${yours.wickets}, ${match.champion.name} ${theirs.runs}/${theirs.wickets}.`;
}

export type Fix = { title: string; text: string };

/** What to change, most costly first. */
export function fixes(r: MatchReview, nameOf: (id: string) => string): Fix[] {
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
  if (!out.length) out.push({ title: "No clear weakness", text: r.winChance >= 0.45 ? "No part of your XI is clearly behind theirs." : "You’re a little behind in several places rather than badly behind in one." });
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

/** Each phase side by side, and the one that went the winner's way most, if any stands out. */
export function phases(match: Match): { lines: PhaseLine[]; key: number | null } {
  const main = match.log!.innings.filter((i) => !i.superOver);
  const of = (s: Side) => main.find((i) => i.batting === s)!;
  const yours = phaseScores(of("challenger")), theirs = phaseScores(of("champion"));
  const won = match.log!.result!.winner === "challenger";
  const chaser = main[1]!.batting, chased = main[1]!.score.runs > main[0]!.score.runs;
  const [win, lose] = won ? [yours, theirs] : [theirs, yours];
  const winnerChased = chased && (chaser === "challenger") === won;
  const swings = PHASES.map((_, p) => {
    const w = win[p]!, l = lose[p]!;
    // A won chase stops early, so compare only as many balls as they needed.
    const part = winnerChased && w.balls < l.balls ? w.balls / l.balls : 1;
    return w.runs - l.runs * part + WICKET_COST[p]! * (l.wickets * part - w.wickets);
  });
  const top = swings.indexOf(Math.max(...swings));
  return { lines: PHASES.map((x, p) => ({ name: x.name, yours: yours[p]!, theirs: theirs[p]! })), key: swings[top]! >= 8 ? top : null };
}
