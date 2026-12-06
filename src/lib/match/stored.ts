import { playersOf } from "@/lib/players";
import type { Coin, Decision, GroundId, Match, MatchKind, MatchLog, MatchMode, MatchOutcome, Side, TeamSheet } from "@/lib/types";
import { playMatch, playOut, type MatchInput } from "./engine";
import { groundOf } from "./grounds";
import { rng, type Seed } from "./rng";
import { scoreText } from "./summary";

// The steps of a match, from the toss to the result. The mock, practice and the game server all use these.

const MIN = 60_000;
/** A match left alone this long plays itself out. */
export const ABANDONED = 15 * MIN;

export type StoredMatch<S extends Seed = Seed> = {
  id: string; kind: MatchKind; mode: MatchMode; opponent: string | null; startedAt: number;
  /** Null: neutral, for matches from before grounds. */
  ground: GroundId | null;
  champion: TeamSheet; challenger: TeamSheet; teamName: string;
  face: Coin; call: Coin | null; tossWinner: Side | null; battingFirst: Side | null;
  seed: S; everyBowler: boolean; decisions: Decision[];
  playedAt: number | null; outcome: MatchOutcome | null; settledAt: number | null; shieldUntil: number | null; defencesBefore: number;
};

export const playersIn = (m: Pick<StoredMatch, "champion" | "challenger">) => playersOf([...m.champion.order, ...m.challenger.order]);

export function inputOf(m: StoredMatch): MatchInput {
  return {
    seed: m.seed, champion: m.champion, challenger: m.challenger, battingFirst: m.battingFirst!, players: playersIn(m), ground: m.ground,
    tactics: m.mode === "tactical" ? { decisions: m.decisions, everyBowler: m.everyBowler } : null,
  };
}
export const logOf = (m: StoredMatch): MatchLog | null => (m.battingFirst ? playMatch(inputOf(m)) : null);
/**
 * When a result counts if its player never finishes watching. A title result normally counts the moment its player has seen it.
 * Until then nobody else can settle it, so a win doesn't start the new champion's setup while they're still watching.
 */
export const dueAt = (m: StoredMatch) => (m.playedAt === null ? null : m.kind === "title" ? m.playedAt + ABANDONED : m.playedAt);

export function scores(log: MatchLog) {
  const total = (side: Side) => scoreText(log.innings.find((i) => i.batting === side)!.score);
  return { mine: total("challenger"), theirs: total("champion") };
}
export const shortMargin = (m: string) => m.replace(/ (with|off) .*$/, "");

/** What the player is allowed to see. */
export function view(m: StoredMatch, log = logOf(m)): Match {
  return {
    id: m.id, kind: m.kind, mode: m.mode, champion: m.champion, challenger: m.challenger, players: playersIn(m), startedAt: m.startedAt, opponent: m.opponent, ground: m.ground,
    stage: m.call === null ? "call" : m.battingFirst === null ? "choose" : "play",
    toss: {
      call: m.call, face: m.call === null ? null : m.face, winner: m.tossWinner,
      choice: m.battingFirst === null ? null : m.battingFirst === m.tossWinner ? "bat" : "bowl",
    },
    everyBowler: m.everyBowler, log, outcome: m.outcome, shieldUntil: m.shieldUntil, defencesBefore: m.defencesBefore, mine: true,
  };
}

/** The toss call. If the champion wins it, they choose straight away and the match begins. */
export function callToss<M extends StoredMatch>(m: M, call: Coin, begin: (m: M, battingFirst: Side) => M): M {
  if (m.call) return m;
  const tossWinner: Side = call === m.face ? "challenger" : "champion";
  const called = { ...m, call, tossWinner };
  if (tossWinner === "challenger") return called;
  // They do what captains do at this ground. Where there's no habit, chasing is slightly the more common choice in T20.
  const lean = m.ground ? groundOf(m.ground).lean : null;
  if (lean) return begin(called, lean === "bat" ? "champion" : "challenger");
  const draw = rng(typeof m.seed === "function" ? m.seed(-1, 0) : m.seed)();
  return begin(called, draw < 0.4 ? "champion" : "challenger");
}

export function chooseInnings<M extends StoredMatch>(m: M, choice: "bat" | "bowl", begin: (m: M, battingFirst: Side) => M): M {
  return m.tossWinner !== "challenger" || m.battingFirst ? m : begin(m, choice === "bat" ? "challenger" : "champion");
}

export const started = <M extends StoredMatch>(m: M, battingFirst: Side, now: number): M => ({ ...m, battingFirst, playedAt: now });

export const decided = <M extends StoredMatch>(m: M, d: Decision): M => (m.decisions.some((x) => x.key === d.key) ? m : { ...m, decisions: [...m.decisions, d] });

export function everyBowler<M extends StoredMatch>(m: M, on: boolean): M {
  if (m.everyBowler === on) return m;
  return on ? backfill({ ...m, everyBowler: true }) : { ...m, everyBowler: false };
}
/** Overs already bowled keep their bowler when the user starts picking every one. */
function backfill<M extends StoredMatch>(m: M): M {
  const before = playMatch(inputOf({ ...m, everyBowler: false }));
  let decisions = m.decisions;
  for (let guard = 0; guard < 60; guard++) {
    const { pending } = playMatch(inputOf({ ...m, decisions }));
    if (!pending) break;
    const reached = before.innings[pending.innings]?.balls.some((b) => b.over >= pending.over);
    if (!reached) break;
    decisions = [...decisions, pending.recommended];
  }
  return { ...m, decisions };
}

/** The match with everything left undone done for the user. */
export function finished<M extends StoredMatch>(m: M): M {
  const ready = m.battingFirst ? m : { ...m, call: m.call ?? m.face, tossWinner: m.tossWinner ?? ("challenger" as const), battingFirst: "challenger" as const, playedAt: m.startedAt };
  return { ...ready, decisions: playOut(inputOf(ready)).tactics?.decisions ?? [] };
}
