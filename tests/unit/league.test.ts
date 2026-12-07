import { describe, expect, it } from "vitest";
import { afterMatch, afterMatchLines, dayStart, leaders, rivals, standings, table, windowStart } from "@/lib/league";
import type { League, LeagueResult } from "@/lib/types";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 7, 12, 0); // 17:30 in India
const people = ["Mohit", "Abd", "Avoy", "Ven"].map((name, i) => ({ name, teamName: `${name}’s XI`, you: i === 3, champion: i === 1 }));
const [MOHIT, ABD, AVOY, VEN] = [0, 1, 2, 3];
let n = 0;
const r = (challenger: number, champion: number | null, won: boolean, hoursAgo: number): LeagueResult => ({ id: `m${n++}`, challenger, champion, won, at: NOW - hoursAgo * HOUR });
const league = (...results: LeagueResult[]): League => ({ now: NOW, people, results: results.sort((a, b) => a.at - b.at) });

describe("the points table", () => {
  it("gives 3 for a crown, 1 for a defence and takes 1 for a failed challenge", () => {
    const rows = standings(league(r(MOHIT, AVOY, true, 5), r(VEN, MOHIT, false, 4), r(ABD, MOHIT, false, 3), r(ABD, MOHIT, true, 2)), "all");
    expect(rows.map((x) => [x.name, x.points, x.crowns, x.defences, x.failed])).toEqual([
      ["Mohit", 5, 1, 2, 0],
      ["Abd", 2, 1, 0, 1],
      ["Ven", -1, 0, 0, 1],
    ]);
    // Avoy only lost the crown, which scores nothing, so isn't on the table.
    expect(rows.map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(rows[1]!.winRate).toBe(0.5);
    expect(standings(league(r(VEN, AVOY, false, 1)), "all").find((x) => x.name === "Avoy")!.winRate).toBeNull();
  });

  it("doesn't credit a sample champion's defences to anyone", () => {
    const rows = standings(league(r(VEN, null, false, 1)), "all");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Ven", points: -1 });
  });

  it("breaks ties on crowns, then win rate, then who got there first", () => {
    // Mohit: a crown and two failed challenges, 1 point. Avoy: one defence, 1 point.
    const a = standings(league(r(MOHIT, ABD, true, 5), r(MOHIT, AVOY, false, 4), r(MOHIT, null, false, 3)), "all");
    expect(a.slice(0, 2).map((x) => [x.name, x.points])).toEqual([["Mohit", 1], ["Avoy", 1]]);
    // Both on 3 points with a crown each: Abd won every challenge, Mohit half, though Mohit got there first.
    const b = standings(league(r(MOHIT, null, true, 6), r(MOHIT, null, false, 5), r(AVOY, MOHIT, false, 4), r(ABD, null, true, 3)), "all");
    expect(b.slice(0, 2).map((x) => [x.name, x.points, x.crowns])).toEqual([["Abd", 3, 1], ["Mohit", 3, 1]]);
    // Fully level: whoever got there first.
    const c = standings(league(r(AVOY, null, true, 3), r(MOHIT, null, true, 2)), "all");
    expect(c.map((x) => x.name)).toEqual(["Avoy", "Mohit"]);
  });

  it("counts only the window, with today starting at midnight in India", () => {
    expect(new Date(dayStart(NOW)).toISOString()).toBe("2026-12-06T18:30:00.000Z");
    expect(windowStart("week", NOW)).toBe(NOW - 168 * HOUR);
    const l = league(r(MOHIT, null, true, 200), r(ABD, null, true, 100), r(AVOY, null, true, 6));
    expect(standings(l, "all").map((x) => x.name)).toEqual(["Mohit", "Abd", "Avoy"]);
    expect(standings(l, "week").map((x) => x.name)).toEqual(["Abd", "Avoy"]);
    expect(standings(l, "today").map((x) => x.name)).toEqual(["Avoy"]);
  });

  it("shows who moved since yesterday, and who's new", () => {
    const rows = table(league(r(MOHIT, null, true, 30), r(ABD, null, true, 29), r(ABD, null, true, 2), r(AVOY, null, true, 1)), "week");
    expect(rows.map((x) => [x.name, x.move])).toEqual([["Abd", 1], ["Mohit", -1], ["Avoy", "new"]]);
    expect(table(league(r(MOHIT, null, true, 1)), "today")[0]!.move).toBeNull();
  });

  it("names the leaders, everyone level with them, or nobody", () => {
    const rows = standings(league(r(MOHIT, AVOY, true, 5), r(ABD, AVOY, true, 4), r(VEN, MOHIT, false, 3)), "all");
    expect(leaders(rows, "crowns")).toEqual({ names: ["Mohit", "Abd"], value: 1 });
    expect(leaders(rows, "defences")).toEqual({ names: ["Mohit"], value: 1 });
    expect(leaders([], "crowns")).toBeNull();
  });
});

describe("rivals", () => {
  it("counts both ways round, with form, streaks and crowns taken", () => {
    const l = league(r(VEN, MOHIT, false, 6), r(VEN, MOHIT, false, 5), r(MOHIT, VEN, true, 4), r(VEN, MOHIT, true, 3), r(VEN, MOHIT, false, 2), r(AVOY, VEN, false, 1), r(ABD, MOHIT, false, 0.5));
    const { rows, nemesis, bunny } = rivals(l, VEN);
    expect(rows.map((x) => [x.name, x.played, x.won, x.lost, x.last.join(""), x.streak, x.tookFrom, x.lostTo])).toEqual([
      ["Mohit", 5, 1, 4, "LWLLL", { outcome: "L", n: 1 }, 1, 1],
      ["Avoy", 1, 1, 0, "W", { outcome: "W", n: 1 }, 0, 0],
    ]);
    expect(nemesis).toBe(MOHIT);
    expect(bunny).toBeNull();
    expect(rivals(l, MOHIT).bunny).toBe(VEN);
  });
});

describe("after a match", () => {
  it("says what it did to your place and your record against that champion", () => {
    const l = league(r(MOHIT, null, true, 50), r(ABD, null, true, 40), r(VEN, AVOY, true, 30), r(AVOY, VEN, true, 20), r(VEN, AVOY, true, 1));
    const last = l.results.at(-1)!.id;
    const a = afterMatch(l, last)!;
    expect(a).toMatchObject({ points: 3, rank: 1, before: 3, below: { name: "Mohit", gap: 3 }, against: { name: "Avoy", won: 2, lost: 1 } });
    expect(afterMatchLines(a)).toEqual(["+3 points for taking the crown. Up to the top of this week’s table, 3 points clear of Mohit.", "You lead Avoy 2–1."]);
  });

  it("covers a loss, a first appearance and someone else's match", () => {
    const l = league(r(MOHIT, null, true, 5), r(ABD, null, true, 4), r(VEN, MOHIT, false, 1));
    const loss = afterMatch(l, l.results.at(-1)!.id)!;
    expect(afterMatchLines(loss)).toEqual(["−1 point for the failed challenge. You’re 3rd on this week’s table, 4 points behind Abd.", "Mohit leads you 1–0."]);
    expect(afterMatch(l, l.results[0]!.id)).toBeNull();
    expect(afterMatch(league(r(VEN, null, true, 200)), `m${n - 1}`)).toBeNull();
  });
});
