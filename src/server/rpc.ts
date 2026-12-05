import { GameError } from "@/lib/api/GameApi";
import { GROUND_IDS } from "@/lib/match/grounds";
import type { BowlPlan, Coin, Decision, Lineup, MatchMode } from "@/lib/types";
import type { Sql } from "./db";
import * as game from "./game";
import { cleanName, cleanTeamName, signIn, signOut, type User, userFor } from "./users";

// Turns a request from the browser into a game call. Nothing in it is trusted.

const bad = () => new GameError("badRequest", "That request wasn’t understood.");

const text = (x: unknown, max = 64): string => {
  if (typeof x !== "string" || x.length === 0 || x.length > max) throw bad();
  return x;
};
function oneOf<T extends string>(x: unknown, options: readonly T[]): T {
  const hit = options.find((o) => o === x);
  if (!hit) throw bad();
  return hit;
}
const ids = (x: unknown, max: number): string[] => {
  if (!Array.isArray(x) || x.length > max) throw bad();
  return x.map((id) => text(id, 16));
};
function lineup(x: unknown): Lineup | null {
  if (x === null || x === undefined) return null;
  const { order, overs, keeper } = x as Record<string, unknown>;
  const l: Lineup = { order: ids(order, 11), overs: ids(overs, 20), keeper: keeper === undefined || keeper === null ? null : text(keeper, 20) };
  if (new Set(l.order).size !== l.order.length) throw bad();
  return l;
}
function decision(x: unknown): Decision {
  if (typeof x !== "object" || x === null) throw bad();
  const d = x as Record<string, unknown>;
  const key = text(d.key, 12);
  if ("intent" in d) return { key, intent: oneOf(d.intent, ["defend", "balanced", "attack"]) };
  return { key, bowler: text(d.bowler, 16), plan: d.plan === null ? null : oneOf<BowlPlan>(d.plan, ["attack", "contain", "variation"]) };
}
const flag = (x: unknown): boolean => {
  if (typeof x !== "boolean") throw bad();
  return x;
};

export type Session = { token: string | undefined; set: (token: string) => void; clear: () => void };

export async function rpc(sql: Sql, session: Session, method: unknown, args: unknown): Promise<unknown> {
  if (!Array.isArray(args)) throw bad();
  const user = await userFor(sql, session.token);
  const me = (): User => {
    if (!user) throw new GameError("signIn", "Sign in to play for the crown.");
    return user;
  };
  const [a, b, c] = args as unknown[];
  switch (method) {
    case "getHome": return game.getHome(sql, user);
    case "getBuild": return game.getBuild(sql, user, a === null ? null : text(a));
    case "saveDraft": return game.saveDraft(sql, me(), ids(a, 11), lineup(b));
    case "startMatch": return game.startMatch(sql, me(), oneOf<MatchMode>(a, ["full", "tactical"]), ids(b, 11), lineup(c));
    case "getMatch": return game.getMatch(sql, user, text(a));
    case "callToss": return game.call(sql, me(), text(a), oneOf<Coin>(b, ["heads", "tails"]));
    case "chooseInnings": return game.choose(sql, me(), text(a), oneOf(b, ["bat", "bowl"] as const));
    case "decide": return game.decide(sql, me(), text(a), decision(b));
    case "setEveryBowler": return game.setEveryBowler(sql, me(), text(a), flag(b));
    case "settle": return game.settle(sql, me(), text(a));
    case "setDefence": {
      const d = (typeof a === "object" && a !== null ? a : {}) as Record<string, unknown>;
      return game.setDefence(sql, me(), { ground: oneOf(d.ground, GROUND_IDS), xi: d.xi === null ? null : ids(d.xi, 11), lineup: lineup(d.lineup), lock: flag(d.lock) });
    }
    case "getReigns": return game.getReigns(sql);
    case "getPracticeTeams": return game.getPracticeTeams(sql);
    case "getProfile": return user ? game.getProfile(sql, user) : null;
    case "signIn": {
      if (user) throw new GameError("badRequest", "You’re already signed in.");
      const xi = ids(b, 11);
      session.set(await signIn(sql, text(a, 60), xi.length ? { xi, lineup: lineup(c) } : null));
      return null;
    }
    case "rename": return game.rename(sql, me(), cleanName(text(a, 60)));
    case "setTeamName": return game.setTeamName(sql, me(), cleanTeamName(a === null ? null : text(a, 90)));
    case "signOut":
      await signOut(sql, session.token);
      session.clear();
      return null;
    case "claimAdAttempt": return game.claimAdAttempt(sql, me());
    default: throw bad();
  }
}
