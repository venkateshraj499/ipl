import championsJson from "@/data/champions.json";
import { playersOf } from "@/lib/players";
import { autoLineup, isPace } from "@/lib/rules/lineup";
import { practiceTeams } from "@/lib/starters";
import type { Lineup, MatchLog, Player, TeamSheet } from "@/lib/types";
import { groupOf, playMatch } from "./engine";
import { GROUND_IDS, groundOf, type GroundId } from "./grounds";

// Which grounds suit an XI, found by playing it against a fixed set of teams on every ground with the same random numbers.

export type Fit = "suits" | "ok" | "poor";
export type GroundFit = Record<GroundId, number>;

let refs: { xi: Player[]; sheet: TeamSheet }[] | null = null;
const references = () =>
  (refs ??= [...practiceTeams.slice(1).map((t) => t.xi), ...Object.values(championsJson).map((ids) => playersOf(ids))].map((xi) => ({ xi, sheet: { name: "", ...autoLineup(xi) } })));

/** Runs the XI won or lost by, counting a chase won with balls to spare as more than a few runs. */
function margin(log: MatchLog): number {
  const [a, b] = log.innings;
  const won = b!.score.runs > a!.score.runs;
  const m = b!.score.runs - a!.score.runs + (won ? (120 - b!.score.balls) * 1.3 + (10 - b!.score.wickets) * 2 : 0);
  return b!.batting === "challenger" ? m : -m;
}

/**
 * Runs a match the XI does better (+) or worse (−) on each ground than on its average one, scaled to a 170 par.
 * About 1,000 quick matches: a few hundred milliseconds.
 */
export function groundFit(xi: Player[], lineup: Lineup = autoLineup(xi), rounds = 20): GroundFit {
  const me: TeamSheet = { name: "", ...lineup };
  const total = Object.fromEntries(GROUND_IDS.map((g) => [g, 0])) as GroundFit;
  const teams = references();
  teams.forEach((r, i) => {
    const players = [...xi, ...r.xi];
    for (let k = 0; k < rounds; k++) {
      const seed = (i * 7919 + k * 104729 + 17) >>> 0;
      for (const g of GROUND_IDS) {
        const log = playMatch({ seed, champion: r.sheet, challenger: me, battingFirst: k % 2 ? "champion" : "challenger", players, tactics: null, ground: g, scoreOnly: true });
        total[g] += (margin(log) * 170) / groundOf(g).par;
      }
    }
  });
  const n = teams.length * rounds;
  const mean = GROUND_IDS.reduce((s, g) => s + total[g], 0) / GROUND_IDS.length / n;
  return Object.fromEntries(GROUND_IDS.map((g) => [g, total[g] / n - mean])) as GroundFit;
}

/** Within this many runs of its average ground, a ground is just OK for the XI. */
export const FIT_RUNS = 2;
export const fitOf = (runs: number): Fit => (runs >= FIT_RUNS ? "suits" : runs <= -FIT_RUNS ? "poor" : "ok");

/** The ground that suits the XI best, other than `banned`. */
export function bestGround(fit: GroundFit, banned: GroundId | null): GroundId {
  return GROUND_IDS.filter((g) => g !== banned).reduce((a, b) => (fit[b] > fit[a] ? b : a));
}

const spinner = (p: Player) => /Spin/.test(groupOf(p.id) ?? "");
/** Career strike rate, steadied for short careers. */
const strikeRate = (p: Player) => ((p.career.runs + 260) / (p.career.balls + 200)) * 100;
/** Players a ground helps, for tags in the builder. Only good news: nobody is tagged as unsuited. */
export function helps(p: Player, g: GroundId): boolean {
  const bowler = p.bowl !== null && !p.partTime && (p.bowl ?? 0) >= 75;
  switch (g) {
    case "belter":
      return p.bat >= 75 && strikeRate(p) >= 145;
    case "dust":
      return bowler && spinner(p);
    case "green":
      return bowler && isPace(p) && (p.bowlPhase?.[0] ?? 0) >= 85;
    case "big":
      return bowler && groupOf(p.id) === "wristSpin";
    case "dew":
      return bowler && isPace(p) && (p.bowl ?? 0) >= 80;
  }
}
