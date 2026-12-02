// Balance test: is ₹100cr a fair fight once the champion's 11 are locked?
import { CONFIG as C } from "./config.ts";
import { at, mean, quantile, readJson, rng, sum, writeJson } from "./lib.ts";
import type { Attr } from "./3-attributes.ts";
import { pool } from "./4-rate.ts";
import { players, position, type Role } from "./5-price.ts";
import { duel, makeTeam, type Team } from "./sim.ts";

const attrs = readJson<Record<string, Attr>>(at("attributes.json"));
const { impact, price, role } = readJson<{ impact: Record<string, { bat: number; bowl: number; total: number }>; price: Record<string, number>; role: Record<string, Role> }>(at("prices.json"));
const cost = (xi: string[]) => sum(xi.map((i) => price[i]!));
const legal = (xi: string[], cap: number = C.price.budget) =>
  cost(xi) <= cap && xi.filter((i) => attrs[i]!.overseas).length <= 4 && xi.some((i) => attrs[i]!.keeper) && xi.filter((i) => players.get(i)!.canBowl).length >= 5;

/** Additive guess at strength: seven batters and five bowlers count. */
function proxy(xi: string[], noise: Map<string, number>) {
  const b = [...xi].sort((x, y) => position(x) - position(y)).slice(0, 7);
  const w = xi.filter((i) => players.get(i)!.canBowl).map((i) => impact[i]!.bowl * noise.get(i)!).sort((x, y) => y - x).slice(0, 5);
  const pos = b.map(position);
  const clash = Math.max(0, pos.filter((p) => p < 2.6).length - 3) + (w.length < 5 ? 5 : 0);
  return sum(b.map((i) => impact[i]!.bat * noise.get(i)!)) + sum(w) - clash;
}
function search(from: string[], seed: number, jitter: number, cap: number = C.price.budget, its = 25000) {
  const r = rng(seed);
  const noise = new Map(from.map((i) => [i, 1 + jitter * (r() * 2 - 1)]));
  const pick = () => from[Math.floor(r() * from.length)]!;
  let xi: string[];
  do { const s = new Set<string>(); while (s.size < 11) s.add(pick()); xi = [...s]; } while (!legal(xi, cap));
  let v = proxy(xi, noise), best = xi, bv = v;
  for (let t = 0; t < its; t++) {
    const T = 2.5 * (1 - t / its) + 0.03;
    const y = [...xi];
    for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) { const c = pick(); if (!y.includes(c)) y[Math.floor(r() * 11)] = c; }
    if (!legal(y, cap)) continue;
    const u = proxy(y, noise);
    if (u > v || r() < Math.exp((u - v) / T)) { xi = y; v = u; if (u > bv) { best = y; bv = u; } }
  }
  return best;
}
const team = (xi: string[]): Team => makeTeam(xi.map((i) => players.get(i)!));
const nm = (xi: string[]) => [...xi].sort((a, b) => position(a) - position(b)).map((i) => `${attrs[i]!.name} ${price[i]}`).join(", ");
const rnd = rng(11);

function field(from: string[], n: number, seed: number) {
  const out: string[][] = [];
  for (let s = 0; s < n; s++) out.push(search(from, seed + s, s === 0 ? 0 : 0.25));
  return out;
}
/** Rank by simulated win share against a fixed panel. */
function rankBy(xis: string[][], panel: Team[], each: number) {
  return xis.map((xi) => { const t = team(xi); return { xi, win: mean(panel.map((p) => duel(t, p, each, rnd))) }; }).sort((a, b) => b.win - a.win);
}

const free = search(pool, 1, 0, 1e6);
console.log(`Best XI with no budget costs ₹${cost(free)}cr`);

const all = field(pool, 120, 100);
const panel = all.slice(0, 12).map(team);
const ranked = rankBy(all, panel, 250);
const finalists = rankBy(ranked.slice(0, 12).map((x) => x.xi), panel, 2000);
const champ = finalists[0]!.xi;
console.log(`\nStrongest champion found (₹${cost(champ)}cr): ${nm(champ)}`);

const rest = pool.filter((i) => !champ.includes(i));
const ch = field(rest, 120, 900);
const T = team(champ);
const chRank = ch.map((xi) => ({ xi, win: duel(team(xi), T, 2500, rnd) })).sort((a, b) => b.win - a.win).slice(0, 10)
  .map((x) => ({ xi: x.xi, win: duel(team(x.xi), T, 20000, rnd) })).sort((a, b) => b.win - a.win);
console.log(`Best challenger (₹${cost(chRank[0]!.xi)}cr) wins ${(100 * chRank[0]!.win).toFixed(1)}%: ${nm(chRank[0]!.xi)}`);
console.log(`Top 10 challengers: ${chRank.map((x) => (100 * x.win).toFixed(1)).join(", ")}`);
console.log(`All 120 strong challengers v champion: median ${(100 * quantile(ch.map((xi) => duel(team(xi), T, 1500, rnd)), 0.5)).toFixed(1)}%`);

// What an ordinary user does: spend about the whole budget, sensible shape, no optimiser.
const casual: string[][] = [];
const byRole = Object.fromEntries((["BAT", "WK", "AR", "BOWL"] as const).map((r) => [r, rest.filter((i) => role[i] === r && price[i]! >= 4)])) as Record<Role, string[]>;
const rc = rng(5);
for (let guard = 0; casual.length < 150 && guard < 400_000; guard++) {
  const take = (r: Role, n: number) => { const s = new Set<string>(); while (s.size < n) s.add(byRole[r][Math.floor(rc() * byRole[r].length)]!); return [...s]; };
  const xi = [...take("WK", 1), ...take("BAT", 4), ...take("AR", 2), ...take("BOWL", 4)];
  if (legal(xi) && cost(xi) >= 92) casual.push(xi);
}
const cw = casual.map((xi) => duel(team(xi), T, 1000, rnd));
console.log(`Casual XIs (random names, sensible shape, ₹92–100cr) v champion: median ${(100 * quantile(cw, 0.5)).toFixed(1)}%, middle 80% ${(100 * quantile(cw, 0.1)).toFixed(0)}–${(100 * quantile(cw, 0.9)).toFixed(0)}%`);
const cheap: string[][] = [];
while (cheap.length < 100) { const s = new Set<string>(); while (s.size < 11) s.add(rest[Math.floor(rc() * rest.length)]!); const xi = [...s]; if (legal(xi)) cheap.push(xi); }
console.log(`Careless XIs (random, average ₹${mean(cheap.map(cost)).toFixed(0)}cr) v champion: median ${(100 * quantile(cheap.map((x) => duel(team(x), T, 600, rnd)), 0.5)).toFixed(1)}%`);

// Shapes, all near ₹100cr, against the casual field.
const strong = ranked.slice(0, 40).map((x) => x.xi);
const split = strong.map((xi) => { const b = sum(xi.filter((i) => role[i] === "BAT" || role[i] === "WK").map((i) => price[i]!)), a = sum(xi.filter((i) => role[i] === "AR").map((i) => price[i]!)); return [b, a, cost(xi) - b - a] as const; });
console.log(`\nSpend in the 40 strongest XIs: batters+keepers ₹${mean(split.map((s) => s[0])).toFixed(0)}cr, all-rounders ₹${mean(split.map((s) => s[1])).toFixed(0)}cr, bowlers ₹${mean(split.map((s) => s[2])).toFixed(0)}cr`);
console.log(`Stars (₹12cr+) per strong XI: ${mean(strong.map((xi) => xi.filter((i) => price[i]! >= 12).length)).toFixed(1)}; at the ₹2cr floor: ${mean(strong.map((xi) => xi.filter((i) => price[i]! <= C.price.min).length)).toFixed(1)}`);
const picks = new Map<string, number>();
for (const xi of strong) for (const i of xi) picks.set(i, (picks.get(i) ?? 0) + 1);
const top = [...picks].sort((a, b) => b[1] - a[1]);
console.log(`Distinct players in the 40 strongest XIs: ${top.length}. Most picked: ${top.slice(0, 12).map(([i, n]) => `${attrs[i]!.name} ${Math.round((100 * n) / strong.length)}%`).join(", ")}`);
writeJson(at("balance.json"), { champ, picks: Object.fromEntries(picks), bestChallenger: chRank[0] });

// Different shapes must all be viable: best of 60 searches per shape, against the same champion.
const spend = (xi: string[], f: (r: Role) => boolean) => sum(xi.filter((i) => f(role[i]!)).map((i) => price[i]!));
const shapes: [string, (xi: string[]) => boolean][] = [
  ["batting-heavy (₹65cr+ on batters/keepers)", (xi) => spend(xi, (r) => r === "BAT" || r === "WK") >= 65],
  ["bowling-heavy (₹42cr+ on bowlers)", (xi) => spend(xi, (r) => r === "BOWL") >= 42],
  ["all-rounders (₹30cr+)", (xi) => spend(xi, (r) => r === "AR") >= 30],
  ["stars and scrubs (4+ at ₹13cr+)", (xi) => xi.filter((i) => price[i]! >= 13).length >= 4],
  ["no stars (nobody above ₹11cr)", (xi) => xi.every((i) => price[i]! <= 11)],
];
console.log("\nShapes v the same champion");
for (const [name, ok] of shapes) {
  const found: string[][] = [];
  for (let s = 0; found.length < 25 && s < 400; s++) {
    const r = rng(5000 + s);
    let from = rest;
    if (name.startsWith("no stars")) from = rest.filter((i) => price[i]! <= 11);
    const weight = (i: string) => (name.startsWith("bowling") && role[i] === "BOWL" ? 1.6 : name.startsWith("batting") && role[i] !== "BOWL" && role[i] !== "AR" ? 1.3 : name.startsWith("all") && role[i] === "AR" ? 1.6 : name.startsWith("stars") && price[i]! >= 13 ? 1.5 : 1);
    const saved = new Map(from.map((i) => [i, impact[i]!]));
    for (const i of from) impact[i] = { bat: saved.get(i)!.bat * weight(i), bowl: saved.get(i)!.bowl * weight(i), total: saved.get(i)!.total };
    const xi = search(from, 5000 + Math.floor(r() * 1e6), 0.25, C.price.budget, 12000);
    for (const i of from) impact[i] = saved.get(i)!;
    if (ok(xi)) found.push(xi);
  }
  const w = found.map((xi) => duel(team(xi), T, 3000, rnd)).sort((a, b) => b - a);
  console.log(`  ${name}: ${found.length} XIs, best ${w.length ? (100 * w[0]!).toFixed(1) : "-"}%, median ${w.length ? (100 * quantile(w, 0.5)).toFixed(1) : "-"}%`);
}
