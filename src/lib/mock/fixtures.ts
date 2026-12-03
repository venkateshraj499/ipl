export { playersOf } from "@/lib/players";
export { ARJUN, netsTeam, practiceTeams } from "@/lib/starters";

/** How long the preview's Arjun has held the crown, and challenges seen off. */
export const ARJUN_HELD = { hours: 50, defences: 8 };

/** Sample finished matches for the signed-in preview user, newest first. */
export const sampleMatches = [
  { id: "sample-4", vs: "finishers", kind: "practice", hoursAgo: 5, result: "won", xiSeed: 21 },
  { id: "sample-3", vs: "nets", kind: "practice", hoursAgo: 7, result: "won", xiSeed: 22 },
  { id: "sample-2", vs: "arjun", kind: "title", hoursAgo: 73, result: "lost", xiSeed: 23 },
  { id: "sample-1", vs: "nets", kind: "practice", hoursAgo: 75, result: "lost", xiSeed: 24 },
] as const;
