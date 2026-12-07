import { ordinal, type League, type LeagueResult } from "./types";

// The points table and head-to-head records, worked out from the title results alone.

export type Window = "today" | "week" | "all";
export const WINDOWS: Record<Window, string> = { today: "Today", week: "7 days", all: "All time" };

/** Taking the crown, defending it, and a failed challenge, which hands a point to the champion. */
export const POINTS = { crown: 3, defence: 1, failed: -1 } as const;

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const IST = 330 * MIN;

/** The last midnight in India at or before `at`. */
export const dayStart = (at: number) => Math.floor((at + IST) / DAY) * DAY - IST;

export function windowStart(w: Window, at: number): number {
  return w === "today" ? dayStart(at) : w === "week" ? at - 7 * DAY : -Infinity;
}

export type Standing = {
  person: number;
  name: string;
  teamName: string;
  you: boolean;
  champion: boolean;
  /** 1 for top of the table. */
  rank: number;
  challenges: number;
  crowns: number;
  defences: number;
  failed: number;
  points: number;
  /** Share of challenges won, 0 to 1. Null with no challenges. */
  winRate: number | null;
  /** Places moved in the last 24 hours, up is positive. "new" if they weren't on the table then, null where it isn't tracked. */
  move: number | "new" | null;
};

/** The table for a window, as it stood at `at`. `skip` leaves one match out, to see the table before it. */
export function standings(league: League, w: Window, at = league.now, skip?: string): Standing[] {
  const from = windowStart(w, at);
  const rows = new Map<number, Standing>();
  const reached = new Map<number, number>();
  const row = (i: number) => {
    let r = rows.get(i);
    if (!r) {
      const p = league.people[i]!;
      r = { person: i, name: p.name, teamName: p.teamName, you: p.you, champion: p.champion, rank: 0, challenges: 0, crowns: 0, defences: 0, failed: 0, points: 0, winRate: null, move: null };
      rows.set(i, r);
    }
    return r;
  };
  for (const r of league.results) {
    if (r.at < from || r.at > at || r.id === skip) continue;
    const c = row(r.challenger);
    c.challenges++;
    reached.set(r.challenger, r.at);
    if (r.won) {
      c.crowns++;
      c.points += POINTS.crown;
    } else {
      c.failed++;
      c.points += POINTS.failed;
      if (r.champion !== null) {
        const d = row(r.champion);
        d.defences++;
        d.points += POINTS.defence;
        reached.set(r.champion, r.at);
      }
    }
  }
  const reachedAt = (r: Standing) => reached.get(r.person) ?? 0;
  return [...rows.values()]
    .map((r) => ({ ...r, winRate: r.challenges ? r.crowns / r.challenges : null }))
    // Level on points: more crowns, then the better win rate, then whoever got there first.
    .sort((a, b) => b.points - a.points || b.crowns - a.crowns || (b.winRate ?? -1) - (a.winRate ?? -1) || reachedAt(a) - reachedAt(b) || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** The table now, with how far each person has moved since 24 hours ago. Today's table starts fresh, so it has no moves. */
export function table(league: League, w: Window): Standing[] {
  const now = standings(league, w);
  if (w === "today") return now;
  const before = new Map(standings(league, w, league.now - DAY).map((r) => [r.person, r.rank]));
  return now.map((r) => {
    const was = before.get(r.person);
    return { ...r, move: was === undefined ? "new" : was - r.rank };
  });
}

/** Whoever has the most of something on a table, with everyone level with them. Null if nobody has any. */
export function leaders(rows: Standing[], key: "crowns" | "defences" | "points"): { names: string[]; value: number } | null {
  const value = Math.max(0, ...rows.map((r) => r[key]));
  if (value === 0) return null;
  return { names: rows.filter((r) => r[key] === value).map((r) => r.name), value };
}

export type Outcome = "W" | "L";
export type Rival = {
  person: number;
  name: string;
  played: number;
  won: number;
  lost: number;
  /** Up to five, newest first. */
  last: Outcome[];
  /** The run they're on against this rival. */
  streak: { outcome: Outcome; n: number };
  /** Times you took the crown from them, and they took it from you. */
  tookFrom: number;
  lostTo: number;
};
export type Rivals = { rows: Rival[]; nemesis: number | null; bunny: number | null };

/** Nemesis and bunny need this many matches between you. */
export const RIVAL_MIN = 3;

/** One person's record against everyone they've played, either way round. Most played first. */
export function rivals(league: League, me: number): Rivals {
  const by = new Map<number, Rival>();
  const add = (them: number, outcome: Outcome, took: boolean, lost: boolean) => {
    let r = by.get(them);
    if (!r) {
      r = { person: them, name: league.people[them]!.name, played: 0, won: 0, lost: 0, last: [], streak: { outcome, n: 0 }, tookFrom: 0, lostTo: 0 };
      by.set(them, r);
    }
    r.played++;
    if (outcome === "W") r.won++;
    else r.lost++;
    r.last = [outcome, ...r.last].slice(0, 5);
    r.streak = r.streak.outcome === outcome ? { outcome, n: r.streak.n + 1 } : { outcome, n: 1 };
    if (took) r.tookFrom++;
    if (lost) r.lostTo++;
  };
  for (const r of league.results) {
    if (r.champion === null || r.challenger === r.champion) continue;
    if (r.challenger === me) add(r.champion, r.won ? "W" : "L", r.won, false);
    else if (r.champion === me) add(r.challenger, r.won ? "L" : "W", false, r.won);
  }
  const rows = [...by.values()].sort((a, b) => b.played - a.played || a.name.localeCompare(b.name));
  const pick = (key: "won" | "lost", other: "won" | "lost") =>
    rows.filter((r) => r.played >= RIVAL_MIN && r[key] > r[other]).sort((a, b) => b[key] - a[key] || b[key] / b.played - a[key] / a.played)[0]?.person ?? null;
  return { rows, nemesis: pick("lost", "won"), bunny: pick("won", "lost") };
}

export const you = (league: League) => {
  const i = league.people.findIndex((p) => p.you);
  return i === -1 ? null : i;
};

/** What one of your title matches did to your place on a table. Null unless it's yours and still on that table. */
export type AfterMatch = {
  points: number;
  rank: number;
  /** Your place before this match, or null if it put you on the table. */
  before: number | null;
  /** The person just above, or below if you're top. */
  above: { name: string; gap: number } | null;
  below: { name: string; gap: number } | null;
  /** Your record against the champion you played, this match included. */
  against: { name: string; won: number; lost: number } | null;
};

export function afterMatch(league: League, id: string, w: Window = "week"): AfterMatch | null {
  const m: LeagueResult | undefined = league.results.find((r) => r.id === id);
  if (!m || !league.people[m.challenger]?.you || m.at < windowStart(w, league.now)) return null;
  const now = standings(league, w);
  const me = now.find((r) => r.person === m.challenger)!;
  const before = standings(league, w, league.now, id).find((r) => r.person === m.challenger)?.rank ?? null;
  const above = now[me.rank - 2];
  const below = now[me.rank];
  const h2h = m.champion === null ? null : rivals(league, m.challenger).rows.find((r) => r.person === m.champion);
  return {
    points: m.won ? POINTS.crown : POINTS.failed,
    rank: me.rank,
    before,
    above: above ? { name: above.name, gap: above.points - me.points } : null,
    below: below ? { name: below.name, gap: me.points - below.points } : null,
    against: h2h ? { name: h2h.name, won: h2h.won, lost: h2h.lost } : null,
  };
}

const pts = (n: number) => `${n} ${Math.abs(n) === 1 ? "point" : "points"}`;

/** The lines the Result screen shows for `afterMatch`. */
export function afterMatchLines(a: AfterMatch): string[] {
  const gained = a.points > 0 ? `+${pts(a.points)} for taking the crown.` : `−${pts(-a.points)} for the failed challenge.`;
  let place: string;
  if (a.rank === 1) {
    place = a.before === null ? "You’re top of this week’s table" : a.before > 1 ? "Up to the top of this week’s table" : "Still top of this week’s table";
    if (a.below) place += a.below.gap === 0 ? `, level on points with ${a.below.name}` : `, ${pts(a.below.gap)} clear of ${a.below.name}`;
  } else {
    place = a.before === null ? `You’re ${ordinal(a.rank)} on this week’s table` : a.before > a.rank ? `Up to ${ordinal(a.rank)} this week` : a.before < a.rank ? `Down to ${ordinal(a.rank)} this week` : `Still ${ordinal(a.rank)} this week`;
    if (a.above) place += a.above.gap === 0 ? `, level on points with ${a.above.name}` : `, ${pts(a.above.gap)} behind ${a.above.name}`;
  }
  const lines = [`${gained} ${place}.`];
  if (a.against) {
    const { name, won, lost } = a.against;
    lines.push(won > lost ? `You lead ${name} ${won}–${lost}.` : lost > won ? `${name} leads you ${lost}–${won}.` : `You and ${name} are level, ${won}–${lost}.`);
  }
  return lines;
}
