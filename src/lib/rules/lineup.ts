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

/** A legal bowling plan that gives each phase to the bowlers rated best for it. Needs 5 players who can bowl. */
export function autoOvers(xi: Player[]): string[] {
  const bowlers = xi.filter((p) => p.bowlPhase).sort((a, b) => (b.bowl ?? 0) - (a.bowl ?? 0));
  if (bowlers.length < OVERS / MAX_OVERS) throw new Error("Not enough bowlers");
  const byId = new Map(bowlers.map((p) => [p.id, p]));
  const pace = (id: string) => /fast|medium/i.test(byId.get(id)!.bowling ?? "");
  // Later death overs matter slightly more; quicker bowlers take the new ball.
  const worth = (o: number, id: string) => byId.get(id)!.bowlPhase![phaseOf(o)]! * (1 + 0.004 * Math.max(0, o - 14)) + (o < 2 && pace(id) ? 2 : 0);
  let plan = Array.from({ length: OVERS }, (_, o) => bowlers[o % 5]!.id);
  for (let improved = true; improved; ) {
    improved = false;
    const attempt = (next: string[], gain: number) => {
      if (gain > 1e-9 && validPlan(next)) {
        plan = next;
        improved = true;
      }
    };
    for (let i = 0; i < OVERS; i++) {
      for (const b of bowlers) attempt(plan.with(i, b.id), worth(i, b.id) - worth(i, plan[i]!));
      for (let j = i + 1; j < OVERS; j++) {
        const [a, b] = [plan[i]!, plan[j]!];
        attempt(plan.with(i, b).with(j, a), worth(i, b) + worth(j, a) - worth(i, a) - worth(j, b));
      }
    }
  }
  return plan;
}

export const autoLineup = (xi: Player[]): Lineup => ({ order: autoOrder(xi), overs: autoOvers(xi) });

/** Why this lineup can't be played. Empty means legal. */
export function lineupIssues(xi: Player[], l: Lineup): string[] {
  const out: string[] = [];
  const ids = new Set(xi.map((p) => p.id));
  if (l.order.length !== xi.length || new Set(l.order).size !== xi.length || l.order.some((id) => !ids.has(id))) out.push("Your batting order doesn’t match your XI.");
  const bowlers = new Set(xi.filter((p) => p.bowl !== null).map((p) => p.id));
  if (l.overs.length !== OVERS || l.overs.some((id) => !bowlers.has(id))) out.push("Choose a bowler for all 20 overs.");
  if (l.overs.some((id, i) => id === l.overs[i - 1])) out.push("A bowler can’t bowl two overs in a row.");
  if (l.overs.some((id) => oversBowled(l.overs, id) > MAX_OVERS)) out.push("A bowler can bowl 4 overs at most.");
  return out;
}

/** Keeps a saved lineup when players change: newcomers take the empty places, and the bowling plan is kept only if it's still legal. */
export function reconcile(xi: Player[], saved: Lineup | null): Lineup {
  if (!saved || saved.order.length !== xi.length) return autoLineup(xi);
  const ids = new Set(xi.map((p) => p.id));
  const had = new Set(saved.order);
  const added = xi.filter((p) => !had.has(p.id)).sort((a, b) => a.position - b.position);
  const order = saved.order.map((id) => (ids.has(id) ? id : added.shift()!.id));
  const l = { order, overs: saved.overs };
  return lineupIssues(xi, l).length ? { order, overs: autoOvers(xi) } : l;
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
