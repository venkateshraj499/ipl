import { applyChoice, choiceFor, MAX_OVERS, oversBowled, phaseOf } from "@/lib/rules/lineup";
import type { BatPoint, BowlPlan, BowlPoint, InningsScore, Intent, Player } from "@/lib/types";

/** Overs (0-based) at which a user is asked for a plan: start, middle, acceleration and death. */
const POINTS = [0, 6, 12, 17];
export const isPoint = (over: number, superOver: boolean) => (superOver ? over === 0 : POINTS.includes(over));
/** The overs a call made at this over lasts for, 0-based: until the next call. */
export const callSpan = (over: number): [number, number] => [over, (POINTS.find((p) => p > over) ?? 20) - 1];

/** How each call changes the odds. Tuned so that repeating one choice all match never beats the recommended calls by much (tests/unit/engine.test.ts). */
export const INTENT: Record<Intent, { run: number; wicket: number }> = {
  defend: { run: 0.955, wicket: 0.68 },
  balanced: { run: 1, wicket: 1 },
  attack: { run: 1.07, wicket: 1.42 },
};
export const BOWL_PLAN = {
  attack: { run: 1.025, wicket: 1.18 },
  contain: { run: 0.98, wicket: 0.86 },
  /** Works on batters who are settled; a new batter hasn't picked anything to be fooled by. */
  variation: { run: 0.985, wicket: 1.08 },
  variationNew: { run: 1.025, wicket: 0.98 },
};
export const SET_BATTER = 12;

export type Situation = {
  key: string; innings: number; over: number; superOver: boolean;
  score: InningsScore; target: number | null; maxBalls: number;
  batters: [string, string]; overs: string[]; candidates: string[]; squad: Map<string, Player>; faced: Map<string, number>;
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function situation(s: Situation): string {
  const { runs, wickets, balls } = s.score;
  if (s.target !== null) {
    const left = s.maxBalls - balls;
    return `${plural(s.target - runs, "run")} needed off ${plural(left, "ball")}, ${s.superOver ? `${2 - wickets} wickets in hand` : `${10 - wickets} wickets in hand`}`;
  }
  if (balls === 0) return s.superOver ? "Six balls, two wickets" : "First ball of the innings";
  return `${runs}/${wickets} after ${s.over} overs`;
}

export function batPoint(s: Situation): BatPoint {
  const { runs, wickets, balls } = s.score;
  const left = s.maxBalls - balls;
  const rate = s.target !== null ? (6 * (s.target - runs)) / Math.max(1, left) : null;
  const inHand = (s.superOver ? 2 : 10) - wickets;
  let pick: Intent = "balanced";
  if (s.superOver) pick = rate !== null && rate < 6 ? "balanced" : "attack";
  else if (rate !== null) pick = rate > 11 ? "attack" : rate < 6.5 || (inHand <= 4 && rate < 9) ? "defend" : "balanced";
  else if (s.over >= 17) pick = inHand >= 3 ? "attack" : "balanced";
  else if (s.over >= 12) pick = inHand >= 8 ? "attack" : inHand <= 4 ? "defend" : "balanced";
  else pick = inHand <= 6 ? "defend" : "balanced";
  return {
    kind: "bat", key: s.key, innings: s.innings, over: s.over, superOver: s.superOver, situation: situation(s),
    options: [
      { intent: "defend", note: "Fewer runs, far fewer wickets" },
      { intent: "balanced", note: "Play each ball on merit" },
      { intent: "attack", note: "More boundaries, more wickets" },
    ],
    recommended: { key: s.key, intent: pick },
  };
}

const HANDS = { R: "right-handers", L: "left-handers" } as const;

function hint(p: Player, s: Situation): string {
  const ph = ["powerplay", "middle overs", "death"][s.superOver ? 2 : phaseOf(s.over)]!;
  for (const id of s.batters) {
    const b = s.squad.get(id)!;
    if (p.strengths.includes(`Troubles ${HANDS[b.hand]}`)) return `Troubles ${HANDS[b.hand]}`;
    if (p.weaknesses.includes(`Expensive to ${HANDS[b.hand]}`)) return `Expensive to ${HANDS[b.hand]}`;
  }
  return `Rated ${p.bowlPhase![s.superOver ? 2 : phaseOf(s.over)]} in the ${ph}`;
}

export function bowlPoint(s: Situation, askPlan: boolean): BowlPoint {
  const phase = s.superOver ? 2 : phaseOf(s.over);
  const pool = s.candidates.map((id) => s.squad.get(id)!).filter((p) => s.superOver || choiceFor(s.overs, s.over, p.id, s.over).kind !== "blocked");
  const planned = s.overs[s.over]!;
  const ranked = pool.sort((a, b) => (a.id === planned ? -1 : b.id === planned ? 1 : b.bowlPhase![phase]! - a.bowlPhase![phase]!)).slice(0, 4);
  const set = s.batters.some((id) => (s.faced.get(id) ?? 0) >= SET_BATTER);
  const { runs, wickets, balls } = s.score;
  const rate = s.target !== null ? (6 * (s.target - runs)) / Math.max(1, s.maxBalls - balls) : null;
  let plan: BowlPlan = set ? "variation" : "attack";
  if (rate !== null && (rate > 12 || (wickets >= 7 && rate > 9))) plan = "contain";
  else if (s.target === null && s.over >= 17) plan = "contain";
  const bowledBy = s.overs.slice(0, s.over);
  return {
    kind: "bowl", key: s.key, innings: s.innings, over: s.over, superOver: s.superOver, situation: situation(s),
    bowlers: ranked.map((p) => ({ id: p.id, left: s.superOver ? 1 : MAX_OVERS - oversBowled(bowledBy, p.id), note: hint(p, s) })),
    plans: askPlan
      ? [
          { plan: "attack", note: "Hunt wickets, risk runs" },
          { plan: "contain", note: "Dry up runs, fewer wickets" },
          { plan: "variation", note: set ? "Good against a settled batter" : "Better once a batter is settled" },
        ]
      : [],
    recommended: { key: s.key, bowler: planned, plan: askPlan ? plan : null },
  };
}

/** Puts this bowler on now. The overs still to come are rearranged to stay legal. */
export function applyBowler(overs: string[], over: number, id: string, superOver: boolean): string[] {
  return superOver ? [id] : applyChoice(overs, over, id, over);
}
