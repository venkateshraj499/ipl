import type { BuildState, Coin, Decision, HomeState, Lineup, MatchReview, Match, MatchMode, PracticeTeam, Profile, Reign } from "@/lib/types";

export type GameErrorCode = "signIn" | "isChampion" | "shield" | "noAttempts" | "matchOpen" | "illegalTeam" | "notFound" | "tooLate" | "badRequest";

/** A refusal the user can act on. Anything else is a loading failure. */
export class GameError extends Error {
  constructor(public code: GameErrorCode, message: string) {
    super(message);
  }
}

/** The only way screens reach game data. The backend replaces the mock behind this. `vs` is a practice opponent's id, or null for the title. */
export interface GameApi {
  getHome(): Promise<HomeState>;
  getBuild(vs: string | null): Promise<BuildState>;
  saveDraft(ids: string[], vs: string | null): Promise<void>;
  saveLineup(lineup: Lineup, vs: string | null): Promise<void>;

  startMatch(vs: string | null, mode: MatchMode): Promise<string>;
  getMatch(id: string): Promise<Match>;
  callToss(id: string, call: Coin): Promise<Match>;
  chooseInnings(id: string, choice: "bat" | "bowl"): Promise<Match>;
  decide(id: string, decision: Decision): Promise<Match>;
  setEveryBowler(id: string, on: boolean): Promise<Match>;
  /** Confirms a finished match. A title match can be confirmed once `settlesAt` has passed. */
  settle(id: string): Promise<Match>;

  /** Why a finished match went the way it did. */
  getReview(id: string): Promise<MatchReview>;

  getReigns(): Promise<{ now: number; reigns: Reign[] }>;
  getPracticeTeams(): Promise<PracticeTeam[]>;
  getProfile(): Promise<Profile>;

  signIn(displayName: string): Promise<void>;
  rename(displayName: string): Promise<void>;
  /** Null goes back to "<name>’s XI". */
  setTeamName(teamName: string | null): Promise<void>;
  signOut(): Promise<void>;
  claimAdAttempt(): Promise<void>;
  /** Calls back when server state may have changed. Returns an unsubscribe function. */
  subscribe(onChange: () => void): () => void;
}
