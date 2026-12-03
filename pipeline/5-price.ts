// Prices every player by simulated match impact above a replacement player.
import { CONFIG as C } from "./config.ts";
import { at, clamp, mean, pearson, quantile, readJson, rng, sd, sum, writeJson } from "./lib.ts";
import type { Raw } from "./2-aggregate.ts";
import type { Attr } from "./3-attributes.ts";
import { pool, reviews, type Rated } from "./4-rate.ts";
import { innings, plan, type SimPlayer } from "./sim.ts";

const raw = readJson<Raw>(at("raw.json"));
const attrs = readJson<Record<string, Attr>>(at("attributes.json"));
export type Ratings = { bat: Record<string, Rated>; bowl: Record<string, Rated>; matchups: Record<string, { bat: Record<string, { n: number; v: number }>; bowl: Record<string, { n: number; v: number }> }>; refs: { bat: [number, number][]; bowl: [number, number][] } };
const R = readJson<Ratings>(at("ratings.json"));

export const groupOf = (a: Attr) => { const s = a.style; return !s ? null : s.kind === "pace" ? (s.arm === "L" ? "leftPace" : "rightPace") : /Leg|wrist/.test(s.label) ? "wristSpin" : s.arm === "L" ? "leftSpin" : "offSpin"; };
const vals = (o: Record<string, { v: number }>) => Object.fromEntries(Object.entries(o).map(([k, c]) => [k, c.v]));

/** Natural batting position: median of where they actually batted. */
const positions = new Map(Object.keys(raw.players).map((i) => { const p = raw.players[i]!.positions; return [i, p.length ? quantile(p, 0.5) * 0.5 + mean(p) * 0.5 : 10]; }));
export const position = (i: string) => positions.get(i)!;
export const bowlUse = (i: string) => Math.min(1, (R.bowl[i]?.n ?? 0) / Math.max(1, raw.players[i]!.matches) / 20);
export const canBowl = (i: string) => (R.bowl[i]?.n ?? 0) >= C.eligibility.canBowl && bowlUse(i) >= C.eligibility.canBowlUse && attrs[i]!.style !== null;

export function simPlayer(i: string): SimPlayer {
  const b = R.bat[i]!, w = R.bowl[i]!, a = attrs[i]!;
  const S = C.spread, per = [0, 1, 2];
  const batRun = per.map((p) => b.run[p]! + (S.batRun * b.phase[p]!) / R.refs.bat[p]![0]);
  const bowlRun = per.map((p) => w.run[p]! - (S.bowlRun * w.phase[p]!) / R.refs.bowl[p]![0]);
  const bowlWkt = per.map((p) => clamp(w.wkt[p]! + (S.bowlWkt * w.phase[p]!) / (C.wicketCost[p]! * R.refs.bowl[p]![1]), 0.35, 2.6));
  return { id: i, pos: position(i), hand: a.hand ?? "R", group: groupOf(a), canBowl: canBowl(i), batRun, batWkt: b.wkt, bowlRun, bowlWkt, bowlPhase: w.phase, vs: vals(R.matchups[i]!.bat), to: vals(R.matchups[i]!.bowl) };
}
export const players = new Map(pool.map((i) => [i, simPlayer(i)]));

export type Role = "BAT" | "WK" | "AR" | "BOWL";
const batters = pool.filter((i) => R.bat[i]!.n >= C.eligibility.minBallsFaced && position(i) <= 7);
const list = reviews();
export const roleOf = (i: string): Role => list.get(i)!.role;

/** One rating for the whole player. An all-rounder's two skills are joined above 50, so the second one lifts the first without just being added on. */
export function overall(i: string): number {
  const bat = R.bat[i]!.rating, bowl = R.bowl[i]!.rating, role = roleOf(i);
  if (role !== "AR") return role === "BOWL" ? bowl : bat;
  const up = (x: number) => Math.max(0, x - 50) ** C.allRound;
  return Math.min(99, Math.round(50 + (up(bat) + up(bowl)) ** (1 / C.allRound)));
}
export function priceOf(rating: number): number {
  const t = C.price.table;
  const k = t.findIndex(([r]) => rating <= r);
  if (k === 0) return t[0]![1];
  if (k < 0) return t.at(-1)![1];
  const [r0, p0] = t[k - 1]!, [r1, p1] = t[k]!;
  return Math.round((p0 + ((p1 - p0) * (rating - r0)) / (r1 - r0)) * 2) / 2;
}

const avg = (ids: string[], f: (p: SimPlayer) => number[]) => [0, 1, 2].map((k) => mean(ids.map((i) => f(players.get(i)!)[k]!)));
const neutral = { vs: {}, to: {}, hand: "R" as const, group: null };
function synth(id: string, pos: number, batIds: string[], bowlIds: string[]): SimPlayer {
  return { ...neutral, id, pos, canBowl: true, batRun: avg(batIds, (p) => p.batRun), batWkt: avg(batIds, (p) => p.batWkt), bowlRun: avg(bowlIds, (p) => p.bowlRun), bowlWkt: avg(bowlIds, (p) => p.bowlWkt), bowlPhase: avg(bowlIds, (p) => p.bowlPhase) };
}

function main() {
  const bowlers = pool.filter((i) => canBowl(i) && R.bowl[i]!.n >= C.eligibility.minBallsBowled);
  const near = (p: number) => pool.filter((i) => Math.abs(position(i) - p) <= 1.2 && R.bat[i]!.n >= 60);
  const at7 = (z: number, ids: string[], d: "bat" | "bowl") => [...ids].sort((a, b) => Math.abs(R[d][a]!.z - z) - Math.abs(R[d][b]!.z - z)).slice(0, 12);
  const lineup = Array.from({ length: 11 }, (_, k) => synth(`avg${k}`, k + 1, near(k + 1).length ? near(k + 1) : near(9), at7(0, bowlers, "bowl")));
  const attack = Array.from({ length: 5 }, (_, k) => synth(`atk${k}`, 9, near(9), at7(0, bowlers, "bowl")));
  const baseOvers = plan(attack);
  const zq = (d: "bat" | "bowl", ids: string[]) => quantile(ids.map((i) => R[d][i]!.z), 0.1);
  const replBat = synth("rb", 4, at7(zq("bat", batters), batters, "bat"), bowlers);
  const replBowl = synth("rw", 9, near(9), at7(zq("bowl", bowlers), bowlers, "bowl"));

  const G = 20000;
  // Same seed for every player keeps the comparison fair and cuts noise.
  const score = (order: SimPlayer[], overs: SimPlayer[]) => { const r = rng(7); let s = 0; for (let g = 0; g < G; g++) s += innings(order, overs, r).runs; return s / G; };
  const put = (p: SimPlayer, k: number) => lineup.map((x, j) => (j === k ? p : x));
  const base = lineup.map((_, k) => (k < 7 ? score(put(replBat, k), baseOvers) : score(lineup, baseOvers)));
  // The bowler under test bowls four overs in the phases they bowled in real life, so luck in one phase can't be cherry-picked.
  const fourOvers = (p: SimPlayer, mix: number[]) => {
    const slots = [[1, 3, 5], [7, 9, 11, 13], [16, 18]];
    const want = mix.map((x) => (x / sum(mix)) * 4);
    const take = want.map(Math.floor);
    while (sum(take) < 4) { let k = 0; for (const j of [0, 1, 2]) if (want[j]! - take[j]! > want[k]! - take[k]!) k = j; take[k]!++; }
    if (take[2]! > 2) { take[0]! += take[2]! - 2; take[2] = 2; }
    if (take[0]! > 3) { take[1]! += take[0]! - 3; take[0] = 3; }
    const mine = new Set(take.flatMap((n, k) => slots[k]!.slice(0, n)));
    let k = 0;
    return Array.from({ length: 20 }, (_, o) => (mine.has(o) ? p : attack[k++ % 4]!));
  };
  const mixOf = (i: string) => [0, 1, 2].map((k) => sum((raw.bowling[i] ?? []).map((x) => x.ph[k]![0])));
  const groupMix = [7, 9, 4];
  const bowlBase = new Map<string, number>();
  const baseFor = (mix: number[]) => { const o = fourOvers(replBowl, mix); const key = o.map((x) => (x === replBowl ? 1 : 0)).join(""); if (!bowlBase.has(key)) bowlBase.set(key, score(lineup, o)); return bowlBase.get(key)!; };
  console.log(`average innings ${score(lineup, baseOvers).toFixed(1)}; bowling base ${baseFor(groupMix).toFixed(1)}; bat replacement by slot ${base.slice(0, 7).map((x) => x.toFixed(1))}`);

  const impact: Record<string, { bat: number; bowl: number; total: number }> = {};
  for (const i of pool) {
    const p = players.get(i)!;
    const slot = clamp(Math.round(p.pos) - 1, 0, 10);
    const at = (k: number) => score(put({ ...p, vs: {} }, k), baseOvers) - base[k]!;
    // Users choose the batting order, so a lower-order hitter is partly priced for batting at 3.
    const natural = at(slot);
    const bat = slot > 2 && slot <= 7 ? natural + C.price.promotion * Math.max(0, at(2) - natural) : natural;
    const bowl = p.canBowl ? (baseFor(mixOf(i)) - score(lineup, fourOvers({ ...p, group: null, to: {} }, mixOf(i)))) * (0.4 + 0.6 * bowlUse(i)) : 0;
    impact[i] = { bat, bowl, total: Math.max(0, bat) + Math.max(0, bowl) };
  }
  // Simulated impact still carries noise; smooth each part against ability before pricing.
  const line = (ids: string[], d: "bat" | "bowl") => { const x = ids.map((i) => R[d][i]!.ability), y = ids.map((i) => impact[i]![d]); console.log(`${d}: impact v ability correlation ${pearson(x, y).toFixed(3)}, spread ${sd(y).toFixed(2)} runs`); };
  line(batters, "bat"); line(bowlers.filter((i) => bowlUse(i) > 0.8), "bowl");

  const price = Object.fromEntries(pool.map((i) => [i, priceOf(overall(i))]));
  const rating = Object.fromEntries(pool.map((i) => [i, overall(i)]));
  writeJson(at("prices.json"), { impact, price, rating, role: Object.fromEntries(pool.map((i) => [i, roleOf(i)])) });

  for (const r of ["BAT", "WK", "AR", "BOWL"] as const) {
    const ids = pool.filter((i) => roleOf(i) === r).sort((a, b) => rating[b]! - rating[a]! || impact[b]!.total - impact[a]!.total);
    console.log(`\n${r} (${ids.length}) mean ₹${mean(ids.map((i) => price[i]!)).toFixed(1)}: ${ids.slice(0, 22).map((i) => `${attrs[i]!.name} ${rating[i]} ₹${price[i]} (${impact[i]!.bat.toFixed(1)}/${impact[i]!.bowl.toFixed(1)})`).join(", ")}`);
    // What a rating is worth in runs, by role. These should be close, or one role is a bargain.
    console.log([90, 80, 70, 60].map((k) => { const x = ids.filter((i) => rating[i]! >= k && rating[i]! < k + 10); return `${k}s: ${x.length} players, ${mean(x.map((i) => impact[i]!.total)).toFixed(1)} runs`; }).join("; "));
  }
  console.log("\nat floor", pool.filter((i) => price[i] === C.price.min).length, "mean", mean(Object.values(price)).toFixed(2), "sum top 11", sum(Object.values(price).sort((a, b) => b - a).slice(0, 11)));
}
if (import.meta.main) main();
