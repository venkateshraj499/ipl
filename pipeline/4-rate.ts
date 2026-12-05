// Ratings: era-adjusted skill, shrunk for sample size, plus career length, consistency and peak.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG as C } from "./config.ts";
import { at, clamp, mean, pearson, quantile, readJson, ROOT, sd, spearman, sum, wls, writeJson } from "./lib.ts";
import type { Innings, Raw, Split } from "./2-aggregate.ts";
import type { Attr } from "./3-attributes.ts";

const raw = readJson<Raw>(at("raw.json"));
const attrs = readJson<Record<string, Attr>>(at("attributes.json"));
const PH = [0, 1, 2];

function pars(split: Split) {
  const ref = PH.map(() => [0, 0, 0]);
  const par: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(split)) {
    const p = Number(k.split("|")[1]);
    v.forEach((x, i) => (ref[p]![i]! += x));
    par[k] = [v[1] / v[0], v[2] / v[0]];
  }
  return { par, ref: ref.map((r) => [r[1]! / r[0]!, r[2]! / r[0]!] as [number, number]) };
}
export const batPar = pars(raw.league);
export const bowlPar = pars(raw.bowlLeague);

export type Disc = "bat" | "bowl";
const P = { bat: batPar, bowl: bowlPar };
const sign = { bat: 1, bowl: -1 };

/** Era-adjusted value of one phase of one innings, plus normalised runs and wickets. */
function norm(d: Disc, season: string, ph: number, [b, r, w]: readonly [number, number, number]) {
  const par = P[d].par[`${season}|${ph}`]!, ref = P[d].ref[ph]!;
  const runs = (r * ref[0]) / par[0], wk = (w * ref[1]) / par[1];
  const value = sign[d] * (runs - b * ref[0] - C.wicketCost[ph]! * (wk - b * ref[1]));
  return { b, runs, wk, value, expR: b * ref[0], expW: b * ref[1] };
}

type Tot = { n: number; value: number; runs: number; wk: number; expR: number; expW: number };
const zero = (): Tot => ({ n: 0, value: 0, runs: 0, wk: 0, expR: 0, expW: 0 });
type Agg = { all: Tot; ph: Tot[]; innings: { n: number; value: number; season: string; pos: number }[] };

function aggregate(d: Disc, list: Innings[]): Agg {
  const a: Agg = { all: zero(), ph: PH.map(zero), innings: [] };
  for (const i of list) {
    let n = 0, value = 0;
    for (const p of PH) {
      const x = i.ph[p]!;
      if (!x[0] && !x[1]) continue;
      const v = norm(d, i.season, p, x);
      n += v.b; value += v.value;
      for (const t of [a.all, a.ph[p]!]) { t.n += v.b; t.value += v.value; t.runs += v.runs; t.wk += v.wk; t.expR += v.expR; t.expW += v.expW; }
    }
    a.innings.push({ n, value, season: i.season, pos: i.pos ?? 0 });
  }
  return a;
}

export type Rated = {
  n: number; raw: number; skill: number; career: number; consistency: number; peak: number;
  ability: number; z: number; rating: number; phase: number[]; phaseRating: number[];
  run: number[]; wkt: number[];
};

type Fit = { prior: (id: string, n: number) => number; k: number };
const meanPos = (id: string) => Math.min(8, mean(raw.players[id]!.positions) || 8);

function fit(d: Disc, aggs: Map<string, Agg>): Fit {
  const ids = [...aggs.keys()].filter((i) => aggs.get(i)!.all.n >= 60);
  const row = (id: string, n: number) => (d === "bat" ? [1, Math.log(n), meanPos(id)] : [1, Math.log(n)]);
  const y = ids.map((i) => aggs.get(i)!.all.value / aggs.get(i)!.all.n);
  const n = ids.map((i) => aggs.get(i)!.all.n);
  const beta = wls(ids.map((i, j) => row(i, n[j]!)), y, n.map((x) => Math.min(x, 600)));
  const prior = (id: string, m: number) => sum(row(id, clamp(m, 60, 3000)).map((x, j) => x * beta[j]!));
  // Between-player variance (method of moments) after the prior; per-ball noise from innings.
  let ss = 0, balls = 0;
  for (const i of ids) for (const v of aggs.get(i)!.innings) if (v.n >= 6) { const e = v.value - (y[ids.indexOf(i)]! * v.n); ss += e * e; balls += v.n; }
  const noise = ss / balls;
  const N = sum(n);
  const q = sum(ids.map((i, j) => n[j]! * (y[j]! - prior(i, n[j]!)) ** 2));
  const tau = (q - ids.length * noise) / (N - sum(n.map((x) => x * x)) / N);
  return { prior, k: noise / Math.max(tau, 1e-4) };
}

const scale = (xs: number[]) => { const m = mean(xs), s = sd(xs); return (x: number) => (x - m) / s; };

/** A rating out of 99, and where it stands among regular players (z). Below 60 a point is worth less, because the list stops being real batters or bowlers. */
export type Ladder = { z: (rating: number) => number; rating: (z: number) => number };
function ladder(m: number, s: number): Ladder {
  const z60 = (60 - m) / s, low = (z60 + 3.2) / 40;
  return { z: (r) => (r >= 60 ? (r - m) / s : z60 - (60 - r) * low), rating: (z) => clamp(z >= z60 ? m + s * z : 60 - (z60 - z) / low, 20, 99) };
}

export function rate(d: Disc, source: Record<string, Innings[]>, pool: string[], fixed?: { l: Ladder; rating: (id: string) => number | undefined; cap: number }) {
  const aggs = new Map(Object.entries(source).map(([i, l]) => [i, aggregate(d, l)] as const).filter(([, a]) => a.all.n > 0));
  const f = fit(d, aggs);
  const est = (id: string) => {
    const a = aggs.get(id)?.all ?? zero();
    const pr = f.prior(id, a.n || 60);
    return a.n ? pr + (a.n / (a.n + f.k)) * (a.value / a.n - pr) : pr;
  };
  const core = pool.filter((i) => (aggs.get(i)?.all.n ?? 0) >= (d === "bat" ? C.eligibility.minBallsFaced : C.eligibility.minBallsBowled));
  const repl = quantile(core.map(est), 0.1);

  const career = (id: string) => Math.sqrt(Math.max(0, (est(id) - repl) * (aggs.get(id)?.all.n ?? 0)));
  const peak = (id: string) => {
    const by = new Map<string, number>();
    for (const i of aggs.get(id)?.innings ?? []) by.set(i.season, (by.get(i.season) ?? 0) + i.value - repl * i.n);
    const best = [...by.values()].sort((a, b) => b - a).slice(0, 3);
    return Math.sqrt(Math.max(0, sum(best) / 3));
  };
  // Consistency: share of real innings/spells that helped the team, against the norm for that batting position.
  const minB = d === "bat" ? 1 : 12;
  const slot = (p: number) => (d === "bat" ? Math.min(8, Math.max(1, p)) : 0);
  const norms = new Map<number, [number, number]>();
  for (const a of aggs.values()) for (const i of a.innings) if (i.n >= minB) { const c = norms.get(slot(i.pos)) ?? [0, 0]; c[0] += i.value > 0 ? 1 : 0; c[1]++; norms.set(slot(i.pos), c); }
  const consistency = (id: string) => {
    let got = 0, n = 0;
    for (const i of aggs.get(id)?.innings ?? []) if (i.n >= minB) { const c = norms.get(slot(i.pos))!; got += (i.value > 0 ? 1 : 0) - c[0] / c[1]; n++; }
    return got / (n + 25);
  };
  const volume = (id: string) => Math.sqrt(aggs.get(id)?.all.n ?? 0);
  const zv = scale(core.map(volume)), zs = scale(core.map(est)), zc = scale(core.map(career)), zk = scale(core.map(consistency)), zp = scale(core.map(peak));
  const W = C.weights;
  const comp = (id: string) => W.skill * zs(est(id)) + W.career * zc(career(id)) + W.volume * zv(volume(id)) + W.consistency * zk(consistency(id)) + W.peak * zp(peak(id));
  const zAll = scale(core.map(comp));
  const ms = mean(core.map(est)), ss = sd(core.map(est));

  // A phase is judged against players in the same job. An opener still in at the death is set, and a spinner is only
  // given a death over when it suits, so both look better there than they are. Batters are grouped by where they bat, bowlers by pace or spin.
  const group = (id: string) => (d === "bat" ? [2.5, 4.5, 6.5].findIndex((x) => meanPos(id) <= x) + 1 || 4 : attrs[id]?.style?.kind === "spin" ? 1 : 0);
  const usual = new Map<number, number[]>();
  for (const g of new Set(core.map(group))) {
    const ids = core.filter((i) => group(i) === g);
    usual.set(g, PH.map((p) => {
      let gap = 0, n = 0;
      for (const i of ids) { const a = aggs.get(i)!, t = a.ph[p]!; if (t.n) { gap += t.value - (a.all.value / a.all.n) * t.n; n += t.n; } }
      return n ? gap / n : 0;
    }));
  }

  const out: Record<string, Rated> = {};
  for (const id of pool) {
    const a = aggs.get(id) ?? aggregate(d, []);
    const own = fixed?.rating(id), most = fixed ? fixed.l.z(fixed.cap) : Infinity;
    const z = own !== undefined ? fixed!.l.z(own) : Math.min(most, zAll(comp(id)));
    const show = (v: number) => Math.round(fixed ? fixed.l.rating(v) : clamp(62 + 10.5 * v, 20, 99));
    const ability = ms + ss * z;
    const rawRate = a.all.n ? a.all.value / a.all.n : 0;
    const norm = usual.get(group(id)) ?? PH.map(() => 0);
    const dev = PH.map((p) => { const t = a.ph[p]!; return t.n ? (t.n / (t.n + C.phaseShrink[d][p]!)) * (t.value / t.n - rawRate - norm[p]!) : 0; });
    // Keep the phase profile centred on the overall ability.
    const c = a.all.n ? sum(PH.map((p) => dev[p]! * a.ph[p]!.n)) / a.all.n : 0;
    const phase = PH.map((p) => ability + dev[p]! - c);
    const run: number[] = [], wkt: number[] = [];
    for (const p of PH) {
      const ref = P[d].ref[p]!;
      // Style (fast scorer or hard to dismiss) comes from the whole career; phase skill arrives through the gap below.
      let m = (a.all.runs + 200 * ref[0]) / (a.all.expR + 200 * ref[0]);
      let x = (a.all.wk + 900 * ref[1]) / (a.all.expW + 900 * ref[1]);
      const value = sign[d] * (ref[0] * (m - 1) - C.wicketCost[p]! * ref[1] * (x - 1));
      const gap = phase[p]! - value;
      m += (sign[d] * 0.6 * gap) / ref[0];
      x -= (sign[d] * 0.4 * gap) / (C.wicketCost[p]! * ref[1]);
      run.push(clamp(m, 0.55, 1.6)); wkt.push(clamp(x, 0.35, 2.6));
    }
    out[id] = {
      n: a.all.n, raw: rawRate, skill: est(id), career: career(id) ** 2, consistency: consistency(id), peak: peak(id) ** 2,
      ability, z, rating: show(z), phase, phaseRating: phase.map((v) => show((v - ms) / ss)), run, wkt,
    };
  }
  if (fixed) for (const [g, n] of usual) console.log(`${d} group ${g}: usual phase gap per ball ${n.map((x) => x.toFixed(3)).join(" ")}`);
  return { out, k: f.k, repl, ms, ss, est, core, aggs };
}

const balls = (l?: Innings[]) => sum((l ?? []).map((i) => sum(i.ph.map((p) => p[0]))));
export const pool = Object.keys(raw.players).filter((i) => balls(raw.batting[i]) >= C.eligibility.minBallsFaced || balls(raw.bowling[i]) >= C.eligibility.minBallsBowled);

/** Every player's main skill is set by hand in reviewed-ratings.csv, from their record, honours and standing. Change a number there and run steps 4 to 7. */
export type Review = { role: "BAT" | "WK" | "AR" | "BOWL"; bat?: number; bowl?: number };
export function reviews(): Map<string, Review> {
  const ids = new Map(pool.map((i) => [attrs[i]!.name, i]));
  return new Map(readFileSync(join(ROOT, "reviewed-ratings.csv"), "utf8").trim().split("\n").slice(1).map((line) => {
    const [name, role, bat, bowl] = line.trim().split(",");
    const id = ids.get(name!);
    if (!id) throw new Error(`reviewed-ratings.csv: no player ${name}`);
    const num = (x?: string) => (x ? Number(x) : undefined);
    return [id, { role: role as Review["role"], bat: num(bat), bowl: num(bowl) }];
  }));
}
/** Reviewed ratings, put on the same footing as the measured ones. An unreviewed second skill keeps its measured place, up to a limit. */
function reviewed(d: Disc, source: Record<string, Innings[]>) {
  const first = rate(d, source, pool), list = reviews();
  const own = first.core.flatMap((i) => list.get(i)?.[d] ?? []);
  const l = ladder(mean(own), sd(own));
  return rate(d, source, pool, { l, rating: (i) => list.get(i)?.[d], cap: d === "bat" ? 62 : 60 });
}

function main() {
  const bat = reviewed("bat", raw.batting);
  const bowl = reviewed("bowl", raw.bowling);
  const measured = { bat: rate("bat", raw.batting, pool), bowl: rate("bowl", raw.bowling, pool) };

  // How far each reviewed rating is from what the record alone says, for checking.
  for (const d of ["bat", "bowl"] as const) {
    const r = { bat, bowl }[d], ids = r.core.filter((i) => reviews().get(i)?.[d] !== undefined);
    console.log(`\n${d}: reviewed v measured, rank correlation ${spearman(ids.map((i) => r.out[i]!.z), ids.map((i) => measured[d].out[i]!.z)).toFixed(3)}`);
    const gap = (i: string) => r.out[i]!.z - measured[d].out[i]!.z;
    const by = [...ids].sort((x, y) => gap(y) - gap(x));
    console.log("raised most:", by.slice(0, 14).map((i) => `${attrs[i]!.name} ${gap(i).toFixed(1)}`).join(", "), "\nlowered most:", by.slice(-14).map((i) => `${attrs[i]!.name} ${gap(i).toFixed(1)}`).join(", "));
  }

  // Matchups, as small heavily shrunk corrections in runs per ball.
  const grp = (i: string) => { const s = attrs[i]?.style; return !s ? null : s.kind === "pace" ? (s.arm === "L" ? "leftPace" : "rightPace") : /Leg|wrist/.test(s.label) ? "wristSpin" : s.arm === "L" ? "leftSpin" : "offSpin"; };
  type Cell = { n: number; v: number };
  const bm: Record<string, Record<string, Cell>> = {}, wm: Record<string, Record<string, Cell>> = {};
  const tend: Record<string, Cell> = {};
  const cell = (o: Record<string, Cell>, k: string) => (o[k] ??= { n: 0, v: 0 });
  const rows: { b: string; w: string; g: string; h: string; n: number; v: number }[] = [];
  for (const [k, s] of Object.entries(raw.pairs)) {
    const [b, w] = k.split("|") as [string, string];
    const g = grp(w), h = attrs[b]?.hand;
    if (!g || !h) continue;
    let n = 0, v = 0;
    for (const [sp, x] of Object.entries(s)) {
      const [season, p] = sp.split("|") as [string, string];
      const y = norm("bat", season, Number(p), x);
      n += y.b; v += y.value;
    }
    if (!n) continue;
    rows.push({ b, w, g, h, n, v });
    const t = cell(tend, `${h}|${g}`); t.n += n; t.v += v;
  }
  for (const r of rows) {
    const t = tend[`${r.h}|${r.g}`]!;
    const ebat = bat.aggs.get(r.b)!.all.value / bat.aggs.get(r.b)!.all.n;
    const wa = bowl.aggs.get(r.w)!.all;
    const ebowl = wa.n ? -bowl.est(r.w) : 0;
    const resid = r.v - r.n * (ebat * 0.8 + ebowl * 0.8 + t.v / t.n);
    const c = cell((bm[r.b] ??= {}), r.g); c.n += r.n; c.v += resid;
    const d = cell((wm[r.w] ??= {}), r.h); d.n += r.n; d.v -= resid;
  }
  const shrinkCells = (o: Record<string, Cell> | undefined, k: number) => {
    if (!o) return {};
    const N = sum(Object.values(o).map((c) => c.n));
    const avg = sum(Object.values(o).map((c) => c.v)) / N;
    return Object.fromEntries(Object.entries(o).map(([g, c]) => [g, { n: c.n, v: (c.n / (c.n + k)) * (c.v / c.n - avg) }]));
  };
  const matchups = Object.fromEntries(pool.map((i) => [i, { bat: shrinkCells(bm[i], C.matchupShrink.bat), bowl: shrinkCells(wm[i], C.matchupShrink.bowl) }]));
  // Batting hand against bowling type, with the main effects removed because ability already holds them.
  const cells = Object.entries(tend).map(([k, c]) => ({ h: k.split("|")[0]!, g: k.split("|")[1]!, ...c }));
  const avgOf = (f: (c: (typeof cells)[number]) => boolean) => { const s = cells.filter(f); return sum(s.map((c) => c.v)) / sum(s.map((c) => c.n)); };
  const handType = Object.fromEntries(cells.map((c) => [`${c.h}|${c.g}`, c.v / c.n - avgOf((x) => x.h === c.h) - avgOf((x) => x.g === c.g) + avgOf(() => true)]));

  writeJson(at("ratings.json"), { bat: bat.out, bowl: bowl.out, matchups, handType, refs: { bat: batPar.ref, bowl: bowlPar.ref }, meta: { batK: bat.k, bowlK: bowl.k, batRepl: bat.repl, bowlRepl: bowl.repl } });

  const nm = (i: string) => attrs[i]!.name;
  console.log(`shrinkage (balls): batting ${bat.k.toFixed(0)}, bowling ${bowl.k.toFixed(0)}`);
  for (const [label, r] of [["BATTING", bat], ["BOWLING", bowl]] as const) {
    console.log(`\n${label}`);
    [...r.core].sort((a, b) => r.out[b]!.ability - r.out[a]!.ability).slice(0, 30).forEach((i, k) => { const x = r.out[i]!; console.log(`${String(k + 1).padStart(2)} ${nm(i).padEnd(22)} ${x.rating}  skill ${x.skill.toFixed(3)} career ${x.career.toFixed(0)} cons ${x.consistency.toFixed(3)} peak ${x.peak.toFixed(0)} n ${x.n} phases ${x.phaseRating}`); });
  }
  // Validation: odd matches predict even matches; and agreement with player-of-the-match awards.
  for (const [d, src] of [["bat", raw.batting], ["bowl", raw.bowling]] as const) {
    const half = (o: number) => Object.fromEntries(Object.entries(src).map(([i, l]) => [i, l.filter((x) => x.m % 2 === o)]).filter(([, l]) => (l as Innings[]).length)) as Record<string, Innings[]>;
    const a = rate(d, half(0), pool);
    const b = new Map(Object.entries(half(1)).map(([i, l]) => [i, aggregate(d, l).all] as const));
    const ids = a.core.filter((i) => (b.get(i)?.n ?? 0) >= 150);
    const y = ids.map((i) => b.get(i)!.value / b.get(i)!.n), w = ids.map((i) => b.get(i)!.n);
    const c = (f: (i: string) => number) => pearson(ids.map(f), y, w).toFixed(3);
    console.log(`\n${d}: predicting unseen matches for ${ids.length} players: raw rate ${c((i) => a.out[i]!.raw)}, shrunk skill ${c((i) => a.out[i]!.skill)}, final ability ${c((i) => a.out[i]!.ability)}`);
  }
  const reg = pool.filter((i) => raw.players[i]!.matches >= 20);
  const best = (i: string) => Math.max(bat.out[i]!.n >= 300 ? bat.out[i]!.z : -3, bowl.out[i]!.n >= 240 ? bowl.out[i]!.z : -3);
  console.log(`player-of-match awards vs best ability, rank correlation: ${spearman(reg.map(best), reg.map((i) => raw.players[i]!.potm)).toFixed(3)} (skill only ${spearman(reg.map((i) => Math.max(bat.out[i]!.n >= 300 ? bat.out[i]!.skill / bat.ss : -9, bowl.out[i]!.n >= 240 ? bowl.out[i]!.skill / bowl.ss : -9)), reg.map((i) => raw.players[i]!.potm)).toFixed(3)})`);
}
if (import.meta.main) main();
