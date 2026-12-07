import type { BuildState, Coin, Decision, GroundId, HomeState, League, Lineup, MatchReview, Match, MatchMode, PracticeTeam, Profile, Reign } from "@/lib/types";

export type GameErrorCode = "signIn" | "isChampion" | "shield" | "setup" | "noAttempts" | "matchOpen" | "illegalTeam" | "notFound" | "tooLate" | "badRequest";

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

  /** `ground` is for practice: title matches are played on the champion's ground. */
  startMatch(vs: string | null, mode: MatchMode, ground?: GroundId | null): Promise<string>;
  /** A new champion's ground, while they're picking one. Starts the time to change their XI. */
  pickGround(ground: GroundId): Promise<void>;
  /** A new champion's XI, after they pick their ground. `xi` null keeps the XI they won with. Ends setup, so challenges open. */
  lockDefence(xi: string[] | null, lineup: Lineup | null): Promise<void>;
  getMatch(id: string): Promise<Match>;
  callToss(id: string, call: Coin): Promise<Match>;
  chooseInnings(id: string, choice: "bat" | "bowl"): Promise<Match>;
  decide(id: string, decision: Decision): Promise<Match>;
  setEveryBowler(id: string, on: boolean): Promise<Match>;
  /** Confirms a finished match once its player has seen the result. A title win takes the crown there and then. */
  settle(id: string): Promise<Match>;

  /** Why a finished match went the way it did. */
  getReview(id: string): Promise<MatchReview>;

  getReigns(): Promise<{ now: number; reigns: Reign[] }>;
  /** Every title result that counts, for the points table and head-to-heads. */
  getLeague(): Promise<League>;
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
