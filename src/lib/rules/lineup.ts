import type { Lineup, Player } from "@/lib/types";

export const OVERS = 20;
export const MAX_OVERS = 4;
export const PHASES = [
  { name: "Powerplay", from: 0, to: 6 },
  { name: "Middle overs", from: 6, to: 15 },
  { name: "Death overs", from: 15, to: 20 },
] as const;
export const phaseOf = (over: number) => (over < 6 ? 0 : over < 15 ? 1 : 2);

export const BANDS = [
  { name: "Opener", to: 2 },
  { name: "Middle", to: 5 },
  { name: "Finisher", to: 7 },
  { name: "Lower", to: 11 },
] as const;
/** Band for a 0-based batting slot. */
export const bandOf = (slot: number) => BANDS.find((b) => slot < b.to)!.name;

export const oversBowled = (overs: string[], id: string) => overs.filter((o) => o === id).length;

function validPlan(overs: string[]) {
  return overs.every((id, i) => id !== overs[i - 1]) && overs.every((id) => oversBowled(overs, id) <= MAX_OVERS);
}

export const autoOrder = (xi: Player[]) => [...xi].sort((a, b) => a.position - b.position).map((p) => p.id);

export const isPace = (p: Player) => /fast|medium/i.test(p.bowling ?? "");

/**
 * Who takes the new ball: the best seamer opens, and the next-best powerplay seamer bowls over 2.
 * A spinner takes over 2 only when no seamer is close to them in the powerplay, or there is no other seamer.
 */
export function newBall(bowlers: Player[]): [string, string] {
  const pp = (p: Player) => p.bowlPhase![0]!;
  const seamers = bowlers.filter(isPace).sort((a, b) => (b.bowl ?? 0) - (a.bowl ?? 0) || pp(b) - pp(a));
  const first = seamers[0] ?? [...bowlers].sort((a, b) => pp(b) - pp(a))[0]!;
  const rest = bowlers.filter((p) => p !== first).sort((a, b) => pp(b) - pp(a));
  const second = rest.find((p) => isPace(p) && pp(p) >= pp(rest[0]!) - 12) ?? rest[0]!;
  return [first.id, second.id];
}

/** A legal plan that fills overs 3 to 20 with the bowlers who have the fewest overs, so every bowler gets a share. */
function startingPlan(bowlers: Player[], [a, b]: [string, string]): string[] {
  const plan = [a, b];
  const go = (): boolean => {
    if (plan.length === OVERS) return true;
    const left = bowlers.filter((p) => p.id !== plan.at(-1) && oversBowled(plan, p.id) < MAX_OVERS).sort((x, y) => oversBowled(plan, x.id) - oversBowled(plan, y.id));
    for (const p of left) {
      plan.push(p.id);
      if (go()) return true;
      plan.pop();
    }
    return false;
  };
  if (!go()) throw new Error("Not enough bowlers");
  return plan;
}

/** A legal bowling plan: the new-ball pair first, then the best bowlers at the death and in the powerplay, each phase to whoever is rated best for it. Needs 5 players who can bowl. */
export function autoOvers(xi: Player[]): string[] {
  const bowlers = xi.filter((p) => p.bowlPhase).sort((a, b) => (b.bowl ?? 0) - (a.bowl ?? 0));
  if (bowlers.length < OVERS / MAX_OVERS) throw new Error("Not enough bowlers");
  const byId = new Map(bowlers.map((p) => [p.id, p]));
  // A good bowler saves the most runs where the most are scored: at the death, then in the powerplay. The middle overs go to the rest.
  const weight = (o: number) => [1, 0.85, 1.15][phaseOf(o)]! + 0.01 * Math.max(0, o - 14);
  const worth = (o: number, id: string) => byId.get(id)!.bowlPhase![phaseOf(o)]! * weight(o);
  const FIXED = 2;
  // The best bowler always gets at least one powerplay over.
  const best = bowlers[0]!.id;
  const ok = (p: string[]) => validPlan(p) && p.slice(0, PHASES[0].to).includes(best);
  let plan = startingPlan(bowlers, newBall(bowlers));
  if (!ok(plan)) {
    const at = [...Array(PHASES[0].to).keys()].slice(FIXED).find((i) => ok(plan.with(i, best)));
    if (at !== undefined) plan = plan.with(at, best);
  }
  for (let improved = true; improved; ) {
    improved = false;
    const attempt = (next: string[], gain: number) => {
      if (gain > 1e-9 && ok(next)) {
        plan = next;
        improved = true;
      }
    };
    for (let i = FIXED; i < OVERS; i++) {
      for (const b of bowlers) attempt(plan.with(i, b.id), worth(i, b.id) - worth(i, plan[i]!));
      for (let j = i + 1; j < OVERS; j++) {
        const [a, b] = [plan[i]!, plan[j]!];
        attempt(plan.with(i, b).with(j, a), worth(i, b) + worth(j, a) - worth(i, a) - worth(j, b));
      }
    }
  }
  return plan;
}

export const autoLineup = (xi: Player[]): Lineup => ({ order: autoOrder(xi), overs: autoOvers(xi), keeper: null });

/** Who keeps when nobody has chosen: the specialist, judged by IPL stumpings, then by games played. */
export function defaultKeeper(xi: Player[]): string | null {
  return [...xi].filter((p) => p.keeper).sort((a, b) => (b.career.stumpings ?? 0) - (a.career.stumpings ?? 0) || b.career.matches - a.career.matches)[0]?.id ?? null;
}
/** The keeper this lineup uses: the one chosen if they can keep, otherwise the specialist. */
export const keeperOf = (xi: Player[], l: Pick<Lineup, "keeper">): string | null =>
  l.keeper && xi.some((p) => p.id === l.keeper && p.keeper) ? l.keeper : defaultKeeper(xi);

/** Why this lineup can't be played. Empty means legal. */
export function lineupIssues(xi: Player[], l: Lineup): string[] {
  const out: string[] = [];
  const ids = new Set(xi.map((p) => p.id));
  if (l.order.length !== xi.length || new Set(l.order).size !== xi.length || l.order.some((id) => !ids.has(id))) out.push("Your batting order doesn’t match your XI.");
  const bowlers = new Set(xi.filter((p) => p.bowl !== null).map((p) => p.id));
  if (l.overs.length !== OVERS || l.overs.some((id) => !bowlers.has(id))) out.push("Choose a bowler for all 20 overs.");
  if (l.overs.some((id, i) => id === l.overs[i - 1])) out.push("A bowler can’t bowl two overs in a row.");
  if (l.overs.some((id) => oversBowled(l.overs, id) > MAX_OVERS)) out.push("A bowler can bowl 4 overs at most.");
  if (l.keeper && !xi.some((p) => p.id === l.keeper && p.keeper)) out.push("Choose a wicketkeeper from your XI.");
  return out;
}

/** Keeps a saved lineup when players change: newcomers take the empty places, and the bowling plan is kept only if it's still legal. */
export function reconcile(xi: Player[], saved: Lineup | null): Lineup {
  if (!saved || saved.order.length !== xi.length) return autoLineup(xi);
  const ids = new Set(xi.map((p) => p.id));
  const had = new Set(saved.order);
  const added = xi.filter((p) => !had.has(p.id)).sort((a, b) => a.position - b.position);
  const order = saved.order.map((id) => (ids.has(id) ? id : added.shift()!.id));
  const keeper = saved.keeper && xi.some((p) => p.id === saved.keeper && p.keeper) ? saved.keeper : null;
  const l = { order, overs: saved.overs, keeper };
  return lineupIssues(xi, l).length ? { order, overs: autoOvers(xi), keeper } : l;
}

export type BowlerChoice = { kind: "current" } | { kind: "set" } | { kind: "swap"; with: number } | { kind: "blocked"; reason: string };

/** What picking this bowler for this over would do. Every choice offered leaves the plan legal. Overs before `from` are already bowled. */
export function choiceFor(overs: string[], over: number, id: string, from = 0): BowlerChoice {
  const now = overs[over];
  if (now === id) return { kind: "current" };
  if (validPlan(overs.with(over, id))) return { kind: "set" };
  const mine = overs.flatMap((o, i) => (o === id && i >= from ? [i] : []));
  const near = (i: number) => (phaseOf(i) === phaseOf(over) ? 0 : 100) + Math.abs(i - over);
  const swap = mine.sort((a, b) => near(a) - near(b)).find((i) => validPlan(overs.with(over, id).with(i, now!)));
  if (swap !== undefined) return { kind: "swap", with: swap };
  const next = [over - 1, over + 1].find((i) => overs[i] === id);
  return { kind: "blocked", reason: next === undefined ? `Already has ${MAX_OVERS} overs` : `Already bowls over ${next + 1}` };
}

export function applyChoice(overs: string[], over: number, id: string, from = 0): string[] {
  const c = choiceFor(overs, over, id, from);
  if (c.kind === "set") return overs.with(over, id);
  if (c.kind === "swap") return overs.with(over, id).with(c.with, overs[over]!);
  return overs;
}
