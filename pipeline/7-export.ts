// Writes the app's catalogue and champion XIs, plus a CSV for review.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG as C } from "./config.ts";
import { at, mean, readJson, rng, ROOT, sum, writeJson } from "./lib.ts";
import type { Innings, Raw } from "./2-aggregate.ts";
import type { Attr } from "./3-attributes.ts";
import { pool } from "./4-rate.ts";
import { bowlUse, canBowl, groupOf, position, players, type Ratings, type Role } from "./5-price.ts";
import { duel, makeTeam } from "./sim.ts";

const raw = readJson<Raw>(at("raw.json"));
const attrs = readJson<Record<string, Attr>>(at("attributes.json"));
const R = readJson<Ratings & { handType: Record<string, number> }>(at("ratings.json"));
const { impact, price, role } = readJson<{ impact: Record<string, { bat: number; bowl: number; total: number }>; price: Record<string, number>; role: Record<string, Role> }>(at("prices.json"));

const tot = (l: Innings[] | undefined) => (l ?? []).reduce((a, i) => { for (const p of i.ph) { a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; } return a; }, [0, 0, 0] as [number, number, number]);
const r1 = (x: number) => Math.round(x * 10) / 10;
const PHASE = ["powerplay", "middle overs", "death overs"];
const TYPE: Record<string, string> = { rightPace: "right-arm pace", leftPace: "left-arm pace", offSpin: "off spin", leftSpin: "left-arm spin", wristSpin: "wrist spin" };

function traits(i: string) {
  const good: string[] = [], weak: string[] = [];
  const b = R.bat[i]!, w = R.bowl[i]!, a = attrs[i]!;
  const bats = role[i] !== "BOWL";
  if (bats) {
    b.phaseRating.forEach((x, k) => { if (x - b.rating >= 4 && x >= 62) good.push(`Scores better in the ${PHASE[k]}`); if (b.rating - x >= 4 && x < 68) weak.push(`Less effective batting in the ${PHASE[k]}`); });
    for (const [g, name] of Object.entries(TYPE)) {
      const edge = (R.handType[`${a.hand}|${g}`] ?? 0) + (R.matchups[i]!.bat[g]?.v ?? 0);
      const n = R.matchups[i]!.bat[g]?.n ?? 0;
      if (n < 60) continue;
      if (edge >= 0.05) good.push(`Strong against ${name}`);
      if (edge <= -0.04) weak.push(`Weaker against ${name}`);
    }
  }
  if (canBowl(i)) {
    w.phaseRating.forEach((x, k) => { if (x - w.rating >= 3 && x >= 62) good.push(`Bowls best in the ${PHASE[k]}`); if (w.rating - x >= 3 && x < 68) weak.push(`Less effective bowling in the ${PHASE[k]}`); });
    const g = groupOf(a);
    for (const [h, name] of [["R", "right-handers"], ["L", "left-handers"]] as const) {
      const edge = -(g ? (R.handType[`${h}|${g}`] ?? 0) : 0) + (R.matchups[i]!.bowl[h]?.v ?? 0);
      if (edge >= 0.05) good.push(`Troubles ${name}`);
      if (edge <= -0.05) weak.push(`Expensive to ${name}`);
    }
  }
  return { good, weak };
}

// The batting and bowling scales each have the same middle, but the best bowlers stand further from theirs than the best batters do, so equal ranks
// had unequal numbers: the fifth-best bowler showed above the best batter. Shown batting ratings are stretched at the top so the same place among
// batters and among bowlers gets about the same number. Only what's shown changes. Prices and matches don't use it.
const shown = (z: number) => 62 + 10.5 * z;
const best = (d: "bat" | "bowl") => pool.filter((i) => R[d][i]!.n >= (d === "bat" ? C.eligibility.minBallsFaced : C.eligibility.minBallsBowled)).map((i) => shown(R[d][i]!.z)).sort((x, y) => y - x);
const bats = best("bat"), bowlsBest = best("bowl");
const knots = [20, 14, 10, 7, 5, 4, 3, 2, 1].map((rank) => [bats[rank - 1]!, Math.min(99, bowlsBest[rank - 1]!)] as const);
const base = knots[0]![0];
function batShown(x: number): number {
  if (x <= base) return Math.round(Math.max(20, x));
  const line: (readonly [number, number])[] = [[base, base], ...knots.slice(1)];
  for (let k = 1; k < line.length; k++) {
    const [x0, y0] = line[k - 1]!, [x1, y1] = line[k]!;
    if (x <= x1) return Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));
  }
  return 99;
}

const catalogue = pool.map((i) => {
  const a = attrs[i]!, p = raw.players[i]!, b = R.bat[i]!, w = R.bowl[i]!;
  const [bf, br, bo] = tot(raw.batting[i]), [wb, wr, ww] = tot(raw.bowling[i]);
  const bowls = canBowl(i);
  const partTime = bowls && bowlUse(i) < 0.35;
  const pos = position(i);
  const t = traits(i);
  return {
    id: i, name: a.name, role: role[i]!, country: a.country, overseas: a.overseas, hand: a.hand, keeper: a.keeper,
    bowling: bowls ? a.style!.label : null, partTime, priceCr: price[i]!,
    bat: batShown(shown(b.z)), bowl: bowls ? w.rating : null, batPhase: b.phaseRating.map(batShown), bowlPhase: bowls ? w.phaseRating : null,
    position: r1(pos), spot: pos <= 2.6 ? "Opener" : pos <= 4.4 ? "Top order" : pos <= 6 ? "Middle order" : pos <= 7.6 ? "Finisher" : "Lower order",
    career: { matches: p.matches, from: Math.min(...p.seasons), to: Math.max(...p.seasons), seasons: p.seasons.length, runs: br, balls: bf, average: bo ? r1(br / bo) : null, strikeRate: bf ? r1((100 * br) / bf) : null, wickets: ww, overs: r1(wb / 6), economy: wb >= 60 ? r1((6 * wr) / wb) : null, bowlingAverage: ww >= 5 ? r1(wr / ww) : null, awards: p.potm },
    strengths: t.good, weaknesses: t.weak,
  };
}).sort((x, y) => y.priceCr - x.priceCr || x.name.localeCompare(y.name));

const ids = new Set(catalogue.map((p) => p.id));
if (ids.size !== catalogue.length) throw new Error("duplicate ids");
for (const p of catalogue) if (!p.hand || !p.name || !(p.priceCr >= C.price.min && p.priceCr <= C.price.max)) throw new Error(`bad record ${p.name}`);

writeJson(join(ROOT, "..", "src", "data", "catalogue.json"), catalogue);

// What the match engine needs: the same numbers the prices were simulated with.
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const nz = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r3(v)]).filter(([, v]) => v !== 0));
writeJson(join(ROOT, "..", "src", "data", "sim.json"), {
  outcomes: raw.outcomes,
  extras: raw.extras.perPhase,
  byes: r3(raw.extras.byes / raw.extras.balls),
  handType: nz(R.handType),
  players: Object.fromEntries(pool.map((i) => {
    const p = players.get(i)!;
    return [i, { group: p.group, batRun: p.batRun.map(r3), batWkt: p.batWkt.map(r3), bowlRun: p.bowlRun.map(r3), bowlWkt: p.bowlWkt.map(r3), vs: nz(p.vs), to: nz(p.to) }];
  })),
});
// Enough to search for new champion XIs, when the ones below are out of date.
if (process.argv.includes("--data-only")) process.exit();

// Champion XIs. Arjun's is the strongest XI found for ₹100cr, searched with the app's own match engine on 2026-12-03. Meera's is the one found that
// beats it most often, without sharing a player. Search again if ratings or prices change. Ravi's is iconic names. Meera and Ravi beat Arjun.
const cost = (xi: string[]) => sum(xi.map((i) => price[i]!));
const idOf = (n: string) => { const p = catalogue.find((x) => x.name === n); if (!p) throw new Error(`no player ${n}`); return p.id; };
function fill(names: string[], avoid: string[]) {
  const xi = names.map(idOf);
  while (xi.length < 11) {
    const left = 11 - xi.length, spare = C.price.budget - cost(xi) - (left - 1) * 4;
    const os = xi.filter((i) => attrs[i]!.overseas).length;
    const c = pool.filter((i) => !xi.includes(i) && !avoid.includes(i) && price[i]! <= spare && raw.players[i]!.matches >= 45 && !(attrs[i]!.overseas && os >= 4) && role[i] !== "WK")
      .sort((x, y) => price[y]! - price[x]! || raw.players[y]!.matches - raw.players[x]!.matches);
    const spinner = xi.some((i) => canBowl(i) && bowlUse(i) > 0.6 && attrs[i]!.style!.kind === "spin");
    const next = (spinner ? c : c.filter((i) => role[i] === "BOWL" && attrs[i]!.style?.kind === "spin"))[0];
    if (!next) throw new Error("cannot fill");
    xi.push(next);
  }
  return xi.sort((x, y) => position(x) - position(y));
}
const arjun = fill(["Robin Uthappa", "Sunil Narine", "Manish Pandey", "Mahela Jayawardene", "Subramaniam Badrinath", "David Miller", "Washington Sundar", "Rinku Singh", "Jofra Archer", "Bhuvneshwar Kumar", "Jasprit Bumrah"], []);
const champions: Record<string, string[]> = {
  arjun,
  meera: fill(["Ruturaj Gaikwad", "Shubman Gill", "AB de Villiers", "Moeen Ali", "Naman Ojha", "Brad Hodge", "Kedar Jadhav", "Axar Patel", "Lasith Malinga", "Sandeep Sharma", "Yuzvendra Chahal"], arjun),
  ravi: fill(["Virender Sehwag", "Gautam Gambhir", "Faf du Plessis", "Rishabh Pant", "Andre Russell", "Lasith Malinga", "Irfan Pathan", "Ishant Sharma"], arjun),
};
for (const [k, xi] of Object.entries(champions)) {
  if (cost(xi) > C.price.budget || xi.filter((i) => attrs[i]!.overseas).length > 4 || !xi.some((i) => attrs[i]!.keeper) || xi.filter(canBowl).length < 5) throw new Error(`${k}'s XI is not legal`);
  if (k !== "arjun" && xi.some((i) => arjun.includes(i))) throw new Error(`${k} shares a player with arjun`);
}
const strong = readJson<{ champ: string[] }>(at("balance.json")).champ;
const T = makeTeam(strong.map((i) => players.get(i)!));

// Sample past reigns, oldest first. Each champion shares no player with the one they beat.
const REIGNS: [string, string, string[]][] = [
  ["house", "Best IPL XI", ["Chris Gayle", "Virat Kohli", "AB de Villiers", "MS Dhoni", "Jasprit Bumrah"]],
  ["priya", "Priya’s Powerplay", ["David Warner", "Rohit Sharma", "Suresh Raina", "Dinesh Karthik", "Rashid Khan", "Bhuvneshwar Kumar"]],
  ["dev", "Dev’s Spin Web", ["Sunil Narine", "KL Rahul", "Shikhar Dhawan", "Kieron Pollard", "Yuzvendra Chahal"]],
  ["kabir", "Kabir’s Finishers", ["Jos Buttler", "Shane Watson", "Andre Russell", "Ravichandran Ashwin", "Trent Boult"]],
  ["sana", "Sana’s Strikers", ["Yashasvi Jaiswal", "Gautam Gambhir", "Rishabh Pant", "Ravindra Jadeja", "Kuldeep Yadav", "Zaheer Khan"]],
];
let previous: string[] = [];
const reigns = REIGNS.map(([id, teamName, names]) => {
  const own = names.map(idOf);
  for (const i of own) if (previous.includes(i)) throw new Error(`${teamName} shares a player with the champion before`);
  const xi = fill(names, [...previous, ...(id === "sana" ? arjun : [])]);
  previous = xi;
  return { id, teamName, xi, strength: Math.round(100 * duel(makeTeam(xi.map((i) => players.get(i)!)), T, 10000, rng(3))) };
});
for (const i of arjun) if (previous.includes(i)) throw new Error("arjun shares a player with sana");
for (const r of reigns) console.log(`${r.teamName} ₹${cost(r.xi)}cr, overseas ${r.xi.filter((i) => attrs[i]!.overseas).length}, bowlers ${r.xi.filter(canBowl).length}, keepers ${r.xi.filter((i) => attrs[i]!.keeper).length}, beats the strongest XI ${r.strength}%: ${r.xi.map((i) => attrs[i]!.name).join(", ")}`);
// A deliberately modest side for a first practice match.
const nets = ["Naman Ojha", "Mandeep Singh", "Manoj Tiwary", "Manish Pandey", "Vijay Shankar", "Deepak Hooda", "Stuart Binny", "Rahul Tewatia", "Shadab Jakati", "Shahbaz Nadeem", "Tushar Deshpande"].map(idOf).sort((x, y) => position(x) - position(y));
const netsTeam = { id: "nets", teamName: "Nets XI", xi: nets, strength: Math.round(100 * duel(makeTeam(nets.map((i) => players.get(i)!)), T, 10000, rng(3))) };
console.log(`Nets XI ₹${cost(nets)}cr, bowlers ${nets.filter(canBowl).length}, strength ${netsTeam.strength}%`);
writeJson(join(ROOT, "..", "src", "data", "reigns.json"), { reigns, nets: netsTeam }, true);
for (const [k, xi] of Object.entries(champions)) console.log(`${k} ₹${cost(xi)}cr, overseas ${xi.filter((i) => attrs[i]!.overseas).length}, beats the strongest XI ${(100 * duel(makeTeam(xi.map((i) => players.get(i)!)), T, 10000, rng(3))).toFixed(0)}%: ${xi.map((i) => attrs[i]!.name).join(", ")}`);

writeJson(join(ROOT, "..", "src", "data", "champions.json"), champions, true);

const q = (x: unknown) => `"${String(x ?? "").replaceAll('"', '""')}"`;
const head = ["Player", "Role", "Price (cr)", "Batting", "Bowling", "Country", "Overseas", "Hand", "Bowling style", "Keeper", "Spot", "Matches", "From", "To", "Runs", "Average", "Strike rate", "Wickets", "Economy", "Awards", "Simulated bat impact", "Simulated bowl impact", "Strengths", "Weaknesses", "Check"];
const rows = catalogue.map((p) => [p.name, p.role, p.priceCr, p.bat, p.bowl, p.country, p.overseas ? "Yes" : "No", p.hand, p.bowling, p.keeper ? "Yes" : "No", p.spot, p.career.matches, p.career.from, p.career.to, p.career.runs, p.career.average, p.career.strikeRate, p.career.wickets, p.career.economy, p.career.awards, r1(impact[p.id]!.bat), r1(impact[p.id]!.bowl), p.strengths.join("; "), p.weaknesses.join("; "), [...attrs[p.id]!.flags, attrs[p.id]!.countrySource === "article" || attrs[p.id]!.countrySource === "assumed" ? `country from ${attrs[p.id]!.countrySource}` : ""].filter(Boolean).join("; ")]);
writeFileSync(join(ROOT, "player-review.csv"), "\uFEFF" + [head, ...rows].map((r) => r.map(q).join(",")).join("\n"));
console.log(`${catalogue.length} players; overseas ${catalogue.filter((p) => p.overseas).length}; keepers ${catalogue.filter((p) => p.keeper).length}; bowlers ${catalogue.filter((p) => p.bowl).length}; mean price ${mean(catalogue.map((p) => p.priceCr)).toFixed(2)}`);
console.log("no traits:", catalogue.filter((p) => !p.strengths.length && !p.weaknesses.length).length);
for (const n of ["Jasprit Bumrah"]) { const p = catalogue.find((x) => x.name === n)!; console.log(n, JSON.stringify({ ...p, id: undefined })); }
