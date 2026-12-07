import type { GroundId } from "@/lib/match/grounds";

export type { GroundId };
export type Role = "BAT" | "WK" | "AR" | "BOWL";

/** "." dot, "W" wicket, "wd" wide, "nb" no-ball (with runs hit off it), "b"/"lb" byes, or runs. */
export type Ball = "." | "1" | "2" | "3" | "4" | "6" | "W" | "wd" | "nb" | "nb1" | "nb2" | "nb3" | "nb4" | "nb6" | "b" | "lb";

export type PlayerSummary = {
  id: string;
  name: string;
  role: Role;
  country: string;
  overseas: boolean;
  priceCr: number;
};

export type Player = PlayerSummary & {
  hand: "R" | "L";
  keeper: boolean;
  /** Bowling style, or null if they can't be used as a bowler. */
  bowling: string | null;
  partTime: boolean;
  /** The whole player out of 99: their main skill, or both together for an all-rounder. */
  rating: number;
  bat: number;
  bowl: number | null;
  /** Ratings for powerplay, middle overs, death overs. */
  batPhase: number[];
  bowlPhase: number[] | null;
  position: number;
  spot: string;
  career: {
    matches: number; from: number; to: number; seasons: number;
    runs: number; balls: number; average: number | null; strikeRate: number | null;
    wickets: number; overs: number; economy: number | null; bowlingAverage: number | null; awards: number;
    /** IPL stumpings: only wicketkeepers make them, so it shows who keeps. */
    stumpings?: number;
  };
  strengths: string[];
  weaknesses: string[];
};

/**
 * The team you are building against. `id` is null for the current champion, otherwise a practice opponent, or DEFEND while a new champion picks the XI they'll defend with (`xi` is then empty).
 * Without a `lineup` they auto-arrange. `ground` is where they play: the title ground, or a past champion's.
 */
export type Opponent = { id: string | null; name: string; teamName: string; xi: Player[]; lineup?: Lineup; ground?: GroundId | null };
/** The `vs` a new champion builds their defending XI under. */
export const DEFEND = "defend";

export type BuildState = {
  players: Player[];
  opponent: Opponent;
  draft: string[];
  /** XIs this user lost title matches with, newest first. Empty for practice. */
  lostXIs: string[][];
  lineup: Lineup | null;
  /** Where the match will be played: the title ground, or for practice the one it starts on. Null is neutral. */
  ground: GroundId | null;
  /** A new champion's XI can change only this many players from the one they won with. */
  keep?: Keep;
};

export type Keep = { from: string[]; changes: number };

/** How an XI plays: batting order (11 ids), who bowls each over (20 ids), and who keeps wicket (null: the specialist, see `defaultKeeper`). */
export type Lineup = { order: string[]; overs: string[]; keeper?: string | null };

export type Side = "champion" | "challenger";
export type Coin = "heads" | "tails";
export type TeamSheet = Lineup & { name: string };
export type Wicket = { out: string; kind: "bowled" | "caught" | "lbw" | "stumped" | "run out"; fielder: string | null };

export type BallEvent = {
  /** 0-based over and the number of legal balls bowled in it once this ball is done. */
  over: number;
  legal: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  ball: Ball;
  /** Runs added to the total, and how many of them the batter hit. */
  runs: number;
  batRuns: number;
  wicket: Wicket | null;
  freeHit: boolean;
  score: InningsScore;
  /** Striker and non-striker for the next ball, or null when the innings is over. */
  next: [string, string] | null;
  text: string;
  milestone: string | null;
};
/** A tactical call the user made (or that was made for them when time ran out), beside the suggestion. */
export type Call = { key: string; over: number; superOver: boolean; kind: "bat" | "bowl"; chosen: Decision; recommended: Decision };
/** `calls` lists the user's calls in this innings, for tactical matches. */
export type InningsLog = { batting: Side; superOver: boolean; target: number | null; balls: BallEvent[]; score: InningsScore; complete: boolean; calls?: Call[] };
export type MatchResult = { winner: Side; margin: string; playerOfMatch: string };
/** `result` is null while a tactical match is waiting on `pending`. */
export type MatchLog = { innings: InningsLog[]; result: MatchResult | null; pending: DecisionPoint | null };

export type Intent = "defend" | "balanced" | "attack";
export type BowlPlan = "attack" | "contain" | "variation";
export type Decision = { key: string; intent: Intent } | { key: string; bowler: string; plan: BowlPlan | null };
type PointBase = { key: string; innings: number; over: number; superOver: boolean; situation: string };
export type BatPoint = PointBase & { kind: "bat"; options: { intent: Intent; note: string }[]; recommended: { key: string; intent: Intent } };
export type BowlPoint = PointBase & {
  kind: "bowl";
  bowlers: { id: string; left: number; note: string }[];
  /** Empty when only the bowler is being chosen. */
  plans: { plan: BowlPlan; note: string }[];
  recommended: { key: string; bowler: string; plan: BowlPlan | null };
};
export type DecisionPoint = BatPoint | BowlPoint;

export type MatchMode = "full" | "tactical";
export type MatchKind = "title" | "practice";
export type MatchOutcome = "won" | "lost" | "exhibition";
export type Match = {
  id: string;
  kind: MatchKind;
  mode: MatchMode;
  /** The defending side. In practice this is the practice opponent. */
  champion: TeamSheet;
  challenger: TeamSheet;
  players: Player[];
  startedAt: number;
  /** Practice opponent's id, or null for a title match. */
  opponent: string | null;
  /** Null: a neutral ground, for matches from before grounds. */
  ground: GroundId | null;
  stage: "call" | "choose" | "play";
  toss: { call: Coin | null; face: Coin | null; winner: Side | null; choice: "bat" | "bowl" | null };
  everyBowler: boolean;
  log: MatchLog | null;
  outcome: MatchOutcome | null;
  /** Shield end after a title win, and the champion's defences before this match. */
  shieldUntil: number | null;
  defencesBefore: number;
  /** False when someone else's finished title match is opened from a shared link: it can be looked at, not played. */
  mine: boolean;
};

export type ReviewAreaId = "top" | "middle" | "lower" | "powerplay" | "middleOvers" | "death";
/** One part of the loser's XI against the same part of the winner's. */
export type ReviewArea = {
  id: ReviewAreaId;
  /** Runs a match this part is worth against theirs. Negative when theirs is better. */
  runs: number;
  /** Average rating, and the lowest-rated player in the challenger's part. */
  yours: number;
  theirs: number;
  weakest: { id: string; rating: number };
};
/** The challenger's chance of winning, 0 to 1, at the start of an over (0-based). `innings` is 2 for the Super Over. */
export type ChancePoint = { innings: number; over: number; chance: number };
/** Why a match went the way it did, measured by replaying it many times. */
export type MatchReview = {
  /** Share of matches this XI would win against that one after the same toss, 0 to 1. */
  winChance: number;
  /** One for each over, then the result. */
  chances: ChancePoint[];
  /** The first innings against what that side usually makes batting first in this match-up. */
  par: { side: Side; made: number; usual: number };
  areas: ReviewArea[];
  /** Runs a match that auto-arrange would add to this batting order and bowling plan. */
  lineup: { batting: number; bowling: number };
  unspent: number;
};

export type MatchSummary = { id: string; kind: MatchKind; opponent: string; myScore: string; theirScore: string; margin: string; outcome: MatchOutcome; at: number };

export type Reign = {
  id: string;
  name: string;
  teamName: string;
  xi: Player[];
  defences: number;
  from: number;
  /** Null for the reigning champion. */
  to: number | null;
  tookFrom: string | null;
  lostTo: string | null;
  strength: number;
  /** 2 for this person's second reign. */
  reignNo: number;
  ground: GroundId | null;
};
export type PracticeTeam = Opponent & { id: string; level: "Easy" | "Medium" | "Hard"; defences: number | null };

export type Profile = {
  now: number;
  /** teamName is null until the user names their XI. */
  viewer: { name: string; teamName: string | null } | null;
  titleWins: number;
  bestReign: number;
  played: number;
  won: number;
  history: MatchSummary[];
  lastLostXI: Player[] | null;
  attempts: Attempts;
  /** Set while this user holds the crown. */
  reign: { defences: number; since: number; protectedUntil: number | null } | null;
};

/** Someone with a title result that counts. People are referred to by their place in `League.people`, so user ids stay private. */
export type LeaguePerson = { name: string; teamName: string; you: boolean; champion: boolean };
/** A title match that counted: won or lost, never an exhibition. `champion` is null for a sample champion. */
export type LeagueResult = { id: string; challenger: number; champion: number | null; won: boolean; at: number };
/** Every counted title result, oldest first, for the tables. */
export type League = { now: number; people: LeaguePerson[]; results: LeagueResult[] };

export type InningsScore = { runs: number; wickets: number; balls: number };

export type SetupStage = "ground" | "squad";

export type Champion = {
  name: string;
  teamName: string;
  xi: Player[];
  defences: number;
  /** Epoch ms. */
  since: number;
  /** Epoch ms while the new-champion shield is up, otherwise null. */
  protectedUntil: number | null;
  /** Where they defend. Null only before grounds. */
  ground: GroundId | null;
  /** Epoch ms while the champion is still choosing their ground and XI: nobody can challenge until then. */
  setupUntil: number | null;
  /** What they're choosing while `setupUntil` is set: first the ground, then up to 3 changes to their XI. */
  setupStage: SetupStage | null;
  /** The ground they won the crown on, which they can't defend on. */
  wonOn: GroundId | null;
};

export type Challenge = {
  id: string;
  challenger: string;
  champion: string;
  challengerScore: string;
  championScore: string;
  outcome: "defended" | "dethroned";
  margin: string;
  at: number;
};

/** When not limited, title matches can be played as often as wanted and the rest doesn't matter. */
export type Attempts = { limited: boolean; left: number; max: number; nextAt: number | null; adsLeft: number };

export type HomeState = {
  now: number;
  viewer: { name: string } | null;
  viewerIsChampion: boolean;
  champion: Champion;
  recent: Challenge[];
  attempts: Attempts;
  /** A title match this user has started and not finished. */
  activeMatch: string | null;
};

/** "19.4", or "20" for whole overs, the way scorecards write them. */
/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
export const formatOvers = (balls: number) => `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ""}`;
export const formatPrice = (cr: number) => `₹${cr.toFixed(1)}cr`;

export function formatAgo(at: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const formatDay = (at: number) => day.format(at);

/** How long a reign lasted: "45 min", "9 hours", "4 days". */
export function formatHeld(ms: number) {
  const n = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : "s"}`;
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? n(hours, "hour") : n(Math.floor(hours / 24), "day");
}
