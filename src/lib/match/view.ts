import type { InningsLog, Match, MatchLog } from "@/lib/types";
import type { Step } from "@/components/match/usePlayback";

const EMPTY = { runs: 0, wickets: 0, balls: 0 };

/** The match as the viewer has seen it so far. */
export function shownInnings(log: MatchLog, step: Step | null, waiting: boolean): InningsLog[] {
  const upTo = (n: number) => log.innings.slice(0, n);
  let out: InningsLog[];
  if (step === null) out = upTo(0);
  else if (step.kind === "end") return log.innings;
  else if (step.kind === "break") out = upTo(step.innings + 1);
  else {
    const inn = log.innings[step.innings]!;
    const balls = inn.balls.slice(0, step.index + 1);
    out = [...upTo(step.innings), { ...inn, balls, score: balls.at(-1)!.score, complete: inn.complete && balls.length === inn.balls.length }];
  }
  const due = step === null ? 0 : waiting && log.pending ? log.pending.innings : -1;
  if (due >= out.length && log.innings[due]) out = [...out, { ...log.innings[due], balls: [], score: EMPTY, complete: false }];
  return out;
}

export const verb = (name: string, one: string, you: string) => (name === "You" ? you : one);

/** "by 14 runs" or "in a Super Over". */
export const byMargin = (margin: string) => (margin === "Super Over" ? "in a Super Over" : `by ${margin}`);

export function resultText(match: Match): string {
  const r = match.log?.result;
  if (!r) return "";
  const n = match[r.winner].name;
  return r.margin === "Super Over" ? `${n} ${verb(n, "wins", "win")} the Super Over` : `${n} ${verb(n, "wins", "win")} by ${r.margin}`;
}

export function tossText(match: Match): string {
  const { winner, choice } = match.toss;
  if (!winner || !choice) return "";
  return `${match[winner].name} won the toss and chose to ${choice}`;
}

export function statusText(match: Match, innings: InningsLog[], finished: boolean): string {
  if (finished) return resultText(match);
  const inn = innings.at(-1);
  if (!inn || (inn.balls.length === 0 && inn.target === null && !inn.superOver)) return tossText(match);
  const n = match[inn.batting].name;
  const max = inn.superOver ? 6 : 120;
  const left = max - inn.score.balls;
  if (inn.target !== null) {
    const need = Math.max(0, inn.target - inn.score.runs);
    if (need === 0 || inn.complete) return need === 0 ? "Target reached" : need === 1 ? "Scores level" : `${need - 1} ${need === 2 ? "run" : "runs"} short`;
    return `${n} ${verb(n, "needs", "need")} ${need} off ${left}${inn.superOver ? "" : `, required rate ${((6 * need) / left).toFixed(2)}`}`;
  }
  if (inn.score.balls === 0) return inn.superOver ? "Super Over" : tossText(match);
  const rate = (6 * inn.score.runs) / inn.score.balls;
  if (inn.superOver) return `Super Over, ${left} ${left === 1 ? "ball" : "balls"} left`;
  return inn.score.balls >= 30 && !inn.complete ? `Run rate ${rate.toFixed(2)}, heading for ${Math.round(rate * 20)}` : `Run rate ${rate.toFixed(2)}`;
}
