import { type BuildState, formatPrice, type Player } from "@/lib/types";

export const RULES = { size: 11, budget: 100, overseas: 4, keepers: 1, bowlers: 5, lostXiChanges: 3, minPrice: 2 } as const;

/** `keep`: a new champion's XI may change at most `changes` players from `from`, the XI they won with. */
export type RuleContext = { locked: ReadonlySet<string>; lostXIs: string[][]; keep?: { from: ReadonlySet<string>; changes: number } };

/** The rules for the XI being built. */
export const contextOf = (b: Pick<BuildState, "opponent" | "lostXIs" | "keep">): RuleContext => ({
  locked: new Set(b.opponent.xi.map((p) => p.id)),
  lostXIs: b.lostXIs,
  ...(b.keep ? { keep: { from: new Set(b.keep.from), changes: b.keep.changes } } : {}),
});

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function tally(xi: Player[]) {
  const spent = xi.reduce((s, p) => s + p.priceCr, 0);
  return {
    count: xi.length,
    spent,
    left: RULES.budget - spent,
    overseas: xi.filter((p) => p.overseas).length,
    keepers: xi.filter((p) => p.keeper).length,
    bowlers: xi.filter((p) => p.bowl !== null).length,
  };
}

/** How many more players must change from the most similar losing XI. Zero when free to play. */
export function changesNeeded(ids: string[], lostXIs: string[][]) {
  const set = new Set(ids);
  return Math.max(0, ...lostXIs.map((xi) => {
    const kept = xi.filter((id) => set.has(id)).length;
    return kept - (RULES.size - RULES.lostXiChanges);
  }));
}

/** Players in the XI who weren't in the one the champion won with. */
export const changesMade = (ids: string[], ctx: RuleContext) => (ctx.keep ? ids.filter((id) => !ctx.keep!.from.has(id)).length : 0);

/** Everything that stops this XI from playing, in plain words. Empty means legal. */
export function teamIssues(xi: Player[], ctx: RuleContext): string[] {
  const t = tally(xi);
  const out: string[] = [];
  if (new Set(xi.map((p) => p.id)).size !== xi.length) out.push("A player is picked twice.");
  if (t.count < RULES.size) out.push(`Pick ${plural(RULES.size - t.count, "more player")}.`);
  if (t.count > RULES.size) out.push(`Remove ${plural(t.count - RULES.size, "player")}.`);
  if (t.left < 0) out.push(`You’re ${formatPrice(-t.left)} over budget.`);
  if (t.overseas > RULES.overseas) out.push(`Remove ${plural(t.overseas - RULES.overseas, "overseas player")}. The limit is ${RULES.overseas}.`);
  if (t.keepers < RULES.keepers) out.push("Add a wicketkeeper.");
  if (t.bowlers < RULES.bowlers) out.push(`Add ${plural(RULES.bowlers - t.bowlers, "more player who can bowl", "more players who can bowl")}.`);
  const taken = xi.filter((p) => ctx.locked.has(p.id));
  if (taken.length) out.push(`Remove ${taken.map((p) => p.name).join(", ")}: in the champion’s XI.`);
  const n = t.count === RULES.size ? changesNeeded(xi.map((p) => p.id), ctx.lostXIs) : 0;
  if (n) out.push(`Change ${plural(n, "more player")} from your losing XI.`);
  const extra = ctx.keep ? changesMade(xi.map((p) => p.id), ctx) - ctx.keep.changes : 0;
  if (extra > 0) out.push(`Bring back ${plural(extra, "player")} from your winning XI. You can change only ${ctx.keep!.changes}.`);
  return out;
}

export type Availability = { state: "open" } | { state: "picked" } | { state: "blocked"; reason: string } | { state: "champion" };

export function availability(p: Player, xi: Player[], ctx: RuleContext): Availability {
  if (xi.some((x) => x.id === p.id)) return { state: "picked" };
  if (ctx.locked.has(p.id)) return { state: "champion" };
  const t = tally(xi);
  if (t.count >= RULES.size) return { state: "blocked", reason: "Your XI is full" };
  if (ctx.keep && !ctx.keep.from.has(p.id) && changesMade(xi.map((x) => x.id), ctx) >= ctx.keep.changes) return { state: "blocked", reason: `You’ve made all ${ctx.keep.changes} changes` };
  if (p.overseas && t.overseas >= RULES.overseas) return { state: "blocked", reason: `You already have ${RULES.overseas} overseas players` };
  if (p.priceCr > t.left) return { state: "blocked", reason: `${formatPrice(p.priceCr - t.left)} over your budget` };
  const after = RULES.size - t.count - 1;
  if (t.left - p.priceCr < after * RULES.minPrice) return { state: "blocked", reason: `Leaves too little for your other ${plural(after, "player")}` };
  return { state: "open" };
}

/** Completes an XI with a sensible shape near the budget. Returns null if it can't. */
export function fillXI(start: Player[], players: Player[], ctx: RuleContext, rnd: () => number = Math.random): Player[] | null {
  const free = players.filter((p) => availability(p, start, ctx).state === "open");
  const need = RULES.size - start.length;
  if (need <= 0) return null;
  let best: Player[] | null = null;
  let bestScore = -Infinity;
  for (let k = 0; k < 6000; k++) {
    const xi = [...start];
    const ids = new Set(xi.map((p) => p.id));
    let left = tally(xi).left;
    let overseas = tally(xi).overseas;
    let changes = ctx.keep ? ctx.keep.changes - changesMade(start.map((p) => p.id), ctx) : Infinity;
    for (let i = 0; i < need; i++) {
      const after = need - i - 1;
      const t = tally(xi);
      const wantKeeper = t.keepers < 1;
      const wantBowler = xi.filter((p) => p.bowl !== null && !p.partTime).length < RULES.bowlers;
      const wantBatter = xi.filter((p) => p.position <= 6.5).length < 6;
      const ok = (p: Player) => !ids.has(p.id) && p.priceCr <= left - after * RULES.minPrice && !(p.overseas && overseas >= RULES.overseas) && (changes > 0 || !!ctx.keep?.from.has(p.id));
      const fits = (p: Player) => (wantKeeper ? p.keeper : wantBatter && (!wantBowler || i % 2 === 0) ? p.position <= 6.5 && !p.keeper : wantBowler ? p.bowl !== null && !p.partTime : true);
      let pick: Player | undefined;
      for (let a = 0; a < 25 && !pick; a++) {
        const c = free[Math.floor(rnd() * free.length)];
        if (c && ok(c) && (a > 18 || fits(c))) pick = c;
      }
      if (!pick) break;
      xi.push(pick);
      ids.add(pick.id);
      left -= pick.priceCr;
      if (pick.overseas) overseas++;
      if (ctx.keep && !ctx.keep.from.has(pick.id)) changes--;
    }
    if (teamIssues(xi, ctx).length) continue;
    const openers = xi.filter((p) => p.position <= 2.6).length;
    const regular = xi.filter((p) => p.bowl !== null && !p.partTime).length;
    const score = tally(xi).spent - 4 * Math.abs(openers - 2) - 5 * Math.max(0, 5 - regular) - 4 * Math.max(0, regular - 6) - 3 * Math.max(0, tally(xi).keepers - 2);
    if (score > bestScore) {
      best = xi;
      bestScore = score;
    }
  }
  return best;
}

/** Lower-case, accent- and punctuation-free, so "Morne" finds Morné and "RP" finds R. P. */
export const searchKey = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[.'’]/g, "").replace(/\b(\w) (?=\w\b)/g, "$1").toLowerCase().trim();
