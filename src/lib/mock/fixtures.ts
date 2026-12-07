export { playersOf } from "@/lib/players";
export { ARJUN, netsTeam, practiceTeams } from "@/lib/starters";

/** How long the preview's Arjun has held the crown, and challenges seen off. */
export const ARJUN_HELD = { hours: 50, defences: 8 };

/**
 * Sample title results for the preview's points table, oldest first: challenger, champion, whether the challenger won, hours ago.
 * All are more than a day old, so today's table starts empty. The two oldest fall out of the 7-day table, so places move.
 */
export const sampleLeague: readonly (readonly [string, string, boolean, number])[] = [
  ["Kabir", "Meera", true, 190],
  ["Meera", "Kabir", false, 170],
  ["Sana", "Kabir", true, 120],
  ["Dev", "Sana", false, 100],
  ["Meera", "Sana", true, 80],
  ["Arjun", "Meera", true, 50],
  ["Dev", "Arjun", false, 45],
  ["Sana", "Arjun", false, 40],
  ["Kabir", "Arjun", false, 30],
  ["Dev", "Arjun", false, 28],
  ["Meera", "Arjun", false, 26],
];

/** Sample finished matches for the signed-in preview user, newest first. */
export const sampleMatches = [
  { id: "sample-4", vs: "finishers", kind: "practice", hoursAgo: 5, result: "won", xiSeed: 21 },
  { id: "sample-3", vs: "nets", kind: "practice", hoursAgo: 7, result: "won", xiSeed: 22 },
  { id: "sample-2", vs: "arjun", kind: "title", hoursAgo: 73, result: "lost", xiSeed: 23 },
  { id: "sample-1", vs: "nets", kind: "practice", hoursAgo: 75, result: "lost", xiSeed: 24 },
] as const;
