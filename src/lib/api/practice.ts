import { ABANDONED, finished, logOf, type StoredMatch } from "@/lib/match/stored";
import { isPlayer } from "@/lib/players";
import { autoLineup, lineupIssues, reconcile } from "@/lib/rules/lineup";
import { teamIssues } from "@/lib/rules/team";
import { isGroundId } from "@/lib/match/grounds";
import type { BuildState, GroundId, Lineup, MatchMode } from "@/lib/types";
import { GameError } from "./GameApi";

// Practice matches and teams being built, kept in this browser.

export type PracticeMatch = StoredMatch<number> & { engine?: number };
type Local = { draft: string[]; lineup: Lineup | null; practiceDraft: string[]; practiceLineup: Lineup | null; matches: PracticeMatch[] };

const KEY = "cricket-crown";
const KEEP = 20;
/**
 * Practice matches are replayed from their seed, so a change to the engine or the ratings would change their scores.
 * Raise this when that happens: matches from before are dropped rather than shown with a different result.
 */
export const ENGINE = 2;

const known = (ids: unknown): string[] => (Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && isPlayer(id)) : []);
/** Forgets a line-up or match that names a player who has left the catalogue. */
const lineup = (l: Lineup | null | undefined) => (l && [...l.order, ...l.overs].every(isPlayer) ? l : null);

/** A practice match's result. Unfinished matches are returned as they are. */
export function settlePractice(m: PracticeMatch, now: number): PracticeMatch {
  const result = m.outcome ? null : logOf(m)?.result;
  return result ? { ...m, outcome: result.winner === "challenger" ? "won" : "lost", settledAt: now } : m;
}

export function loadLocal(now = Date.now()): Local {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Local>;
    const playable = (m: PracticeMatch) => (m.engine ?? 1) === ENGINE && lineup(m.champion) && lineup(m.challenger);
    return {
      draft: known(s.draft), lineup: lineup(s.lineup), practiceDraft: known(s.practiceDraft), practiceLineup: lineup(s.practiceLineup),
      matches: (s.matches ?? [])
        .filter(playable)
        // Matches from before grounds were played on a neutral one.
        .map((m) => ({ ...m, ground: isGroundId(m.ground) ? m.ground : null }))
        .map((m) => (m.outcome || now - m.startedAt <= ABANDONED ? m : settlePractice(finished(m), m.startedAt + ABANDONED))),
    };
  } catch {
    return { draft: [], lineup: null, practiceDraft: [], practiceLineup: null, matches: [] };
  }
}

export function saveLocal(s: Local) {
  localStorage.setItem(KEY, JSON.stringify({ ...s, matches: s.matches.slice(0, KEEP) }));
}

/** A new practice match with the team saved for it. */
export function newPractice(b: BuildState, vs: string, mode: MatchMode, viewer: string | null, ground: GroundId | null): PracticeMatch {
  const byId = new Map(b.players.map((p) => [p.id, p]));
  const xi = b.draft.flatMap((id) => byId.get(id) ?? []);
  const issues = teamIssues(xi, { locked: new Set(b.opponent.xi.map((p) => p.id)), lostXIs: [] });
  if (issues.length) throw new GameError("illegalTeam", issues[0]!);
  const plan = reconcile(xi, b.lineup);
  const planIssues = lineupIssues(xi, plan);
  if (planIssues.length) throw new GameError("illegalTeam", planIssues[0]!);
  const now = Date.now();
  const seed = Math.floor(Math.random() * 2 ** 31);
  const me = viewer ?? "You";
  return {
    id: `p${now.toString(36)}${(seed % 1296).toString(36)}`, kind: "practice", mode, opponent: vs, startedAt: now, engine: ENGINE, ground,
    champion: { name: b.opponent.name, ...(b.opponent.lineup ?? autoLineup(b.opponent.xi)) }, challenger: { name: me, ...plan }, teamName: `${me}’s XI`,
    face: seed % 2 ? "heads" : "tails", call: null, tossWinner: null, battingFirst: null,
    seed, everyBowler: false, decisions: [], playedAt: null, outcome: null, settledAt: null, shieldUntil: null, defencesBefore: 0,
  };
}
