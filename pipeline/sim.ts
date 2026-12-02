// Compact ball-by-ball T20 simulator used to price players and test balance.
// It is a calibration tool, not the final match engine.
import { at, clamp, mean, readJson } from "./lib.ts";
import type { Raw } from "./2-aggregate.ts";

export type SimPlayer = {
  id: string; pos: number; hand: "R" | "L"; group: string | null; canBowl: boolean;
  batRun: number[]; batWkt: number[]; bowlRun: number[]; bowlWkt: number[]; bowlPhase: number[];
  vs: Record<string, number>; to: Record<string, number>;
};
const handType = readJson<{ handType: Record<string, number> }>(at("ratings.json")).handType;
const raw = readJson<Pick<Raw, "outcomes" | "extras">>(at("raw.json"));
const RUNS = [0, 1, 2, 3, 4, 6];
const refs = raw.outcomes.map((o) => {
  const n = o.reduce((a, b) => a + b, 0);
  const w = o[6]! / n;
  const run = o.slice(0, 6).map((x) => x / (n - o[6]!));
  return { w, run, mean: run.reduce((s, p, i) => s + p * RUNS[i]!, 0), perBall: run.reduce((s, p, i) => s + p * RUNS[i]!, 0) * (1 - w) };
});
export const refRun = refs.map((r) => r.perBall);

/** Cumulative run tables, tilted so the mean run rate is multiplied by m. */
const LO = 0.4, STEP = 0.02, N = 91;
const tables = refs.map((r) => Array.from({ length: N }, (_, i) => {
  const target = r.mean * (LO + STEP * i);
  let a = -3, b = 3;
  const tilt = (t: number) => { const p = r.run.map((x, k) => x * Math.exp(t * RUNS[k]!)); const s = p.reduce((x, y) => x + y, 0); return p.map((x) => x / s); };
  for (let k = 0; k < 40; k++) { const t = (a + b) / 2; if (tilt(t).reduce((s, p, j) => s + p * RUNS[j]!, 0) < target) a = t; else b = t; }
  let c = 0;
  return tilt((a + b) / 2).map((p) => (c += p));
}));
const phaseOf = (o: number) => (o < 6 ? 0 : o < 15 ? 1 : 2);
const ex = raw.extras.perPhase.map((e) => ({ wide: e[0]! / e[2]!, nb: e[1]! / e[2]! }));
const bye = raw.extras.byes / raw.extras.balls;

/** Overs per bowler: best phase bowler first at the death, then powerplay, then middle. Max 4, never consecutive. */
export function plan(attack: SimPlayer[], rnd: () => number = Math.random): SimPlayer[] {
  const order = [19, 17, 18, 16, 15, 0, 1, 2, 3, 4, 5, 14, 13, 12, 11, 10, 9, 8, 7, 6];
  for (let tryNo = 0; tryNo < 60; tryNo++) {
    const out: (SimPlayer | null)[] = new Array(20).fill(null);
    const used = new Map<string, number>();
    let ok = true;
    for (const o of order) {
      const c = attack.filter((b) => (used.get(b.id) ?? 0) < 4 && out[o - 1]?.id !== b.id && out[o + 1]?.id !== b.id)
        .sort((x, y) => y.bowlPhase[phaseOf(o)]! - x.bowlPhase[phaseOf(o)]!);
      if (!c.length) { ok = false; break; }
      const pick = c[tryNo === 0 ? 0 : Math.floor(rnd() ** 2 * c.length)]!;
      out[o] = pick;
      used.set(pick.id, (used.get(pick.id) ?? 0) + 1);
    }
    if (ok) return out as SimPlayer[];
  }
  return Array.from({ length: 20 }, (_, o) => attack[o % 5]!);
}

export function innings(order: SimPlayer[], overs: SimPlayer[], rnd: () => number, target = Infinity) {
  let runs = 0, wk = 0, a = 0, b = 1, next = 2, balls = 0;
  for (let o = 0; o < 20; o++) {
    const p = phaseOf(o), bw = overs[o]!, r = refs[p]!, e = ex[p]!;
    for (let legal = 0; legal < 6; ) {
      const u = rnd();
      if (u < e.wide) { runs++; if (runs >= target) return { runs, wk, balls }; continue; }
      const noball = u < e.wide + e.nb;
      const bt = order[a]!;
      const edge = bw.group === null ? 0 : (handType[`${bt.hand}|${bw.group}`] ?? 0) + (bt.vs[bw.group] ?? 0) - (bw.to[bt.hand] ?? 0);
      let m = bt.batRun[p]! * bw.bowlRun[p]! + (0.6 * edge) / r.perBall;
      let x = bt.batWkt[p]! * bw.bowlWkt[p]!;
      if (wk >= 6 && o < 15) { m *= 0.93; x *= 0.93; }
      if (target < Infinity) {
        const need = (target - runs) / Math.max(1, 120 - balls);
        const g = clamp(need / r.perBall - 1.08, -0.3, 0.7);
        m *= 1 + 0.3 * g; x *= 1 + 0.6 * g;
      }
      if (noball) runs++;
      else { legal++; balls++; }
      if (!noball && rnd() < Math.min(0.6, r.w * x)) {
        wk++;
        if (wk === 10) return { runs, wk, balls };
        a = next++;
      } else {
        const t = tables[p]![Math.round((clamp(m, LO, LO + STEP * (N - 1)) - LO) / STEP)]!;
        const v = rnd();
        let k = 0;
        while (k < 5 && v > t[k]!) k++;
        let s = RUNS[k]!;
        runs += s;
        if (s === 0 && rnd() < bye * 2) { runs++; s = 1; }
        if (s & 1) [a, b] = [b, a];
        if (runs >= target) return { runs, wk, balls };
      }
    }
    [a, b] = [b, a];
  }
  return { runs, wk, balls };
}

export type Team = { order: SimPlayer[]; overs: SimPlayer[] };
export function makeTeam(xi: SimPlayer[]): Team {
  const order = [...xi].sort((x, y) => x.pos - y.pos);
  const attack = xi.filter((p) => p.canBowl).sort((x, y) => mean(y.bowlPhase) - mean(x.bowlPhase)).slice(0, 6);
  return { order, overs: plan(attack.slice(0, Math.max(5, Math.min(6, attack.length)))) };
}
/** Share of matches won by A. Ties count half. */
export function duel(A: Team, B: Team, n: number, rnd: () => number) {
  let w = 0;
  for (let i = 0; i < n; i++) {
    const aFirst = i % 2 === 0;
    const [f, s] = aFirst ? [A, B] : [B, A];
    const x = innings(f.order, s.overs, rnd).runs;
    const y = innings(s.order, f.overs, rnd, x + 1).runs;
    const won = x === y ? 0.5 : x > y === aFirst ? 1 : 0;
    w += won;
  }
  return w / n;
}
