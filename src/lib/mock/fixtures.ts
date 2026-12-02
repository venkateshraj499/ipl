import reignsJson from "@/data/reigns.json";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import type { Player } from "@/lib/types";

const byId = new Map(catalogue.map((p) => [p.id, p]));
export const playersOf = (ids: string[]): Player[] =>
  ids.map((id) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Unknown player ${id}`);
    return p;
  });

const HOUR = 3_600_000;
const NAMES: Record<string, string> = { house: "Cricket Crown", priya: "Priya", dev: "Dev", kabir: "Kabir", sana: "Sana" };
// Hours each past champion held the title, and challenges they saw off.
const HELD: Record<string, [number, number]> = { house: [30, 4], priya: [71, 12], dev: [9, 2], kabir: [118, 21], sana: [44, 6] };

export type PastReign = { id: string; name: string; teamName: string; xi: Player[]; defences: number; hours: number; strength: number };
/** Oldest first. The reigning champion follows the last of these. */
export const pastReigns: PastReign[] = reignsJson.reigns.map((r) => ({ ...r, xi: playersOf(r.xi), name: NAMES[r.id]!, hours: HELD[r.id]![0], defences: HELD[r.id]![1] }));
export const netsTeam = { ...reignsJson.nets, name: "Nets XI", xi: playersOf(reignsJson.nets.xi) };
export const ARJUN = { name: "Arjun", teamName: "Arjun’s Invincibles", xi: championXIs.arjun, defences: 8, hours: 50, strength: 44 };

/** Reign start and end times, newest last, ending when the current reign began. */
export function pastDates(currentSince: number) {
  let end = currentSince;
  return [...pastReigns].reverse().map((r) => {
    const span = { id: r.id, from: end - r.hours * HOUR, to: end };
    end = span.from;
    return span;
  }).reverse();
}

/** Sample finished matches for the signed-in preview user, newest first. */
export const sampleMatches = [
  { id: "sample-4", vs: "kabir", kind: "practice", hoursAgo: 5, result: "won", xiSeed: 21 },
  { id: "sample-3", vs: "nets", kind: "practice", hoursAgo: 7, result: "won", xiSeed: 22 },
  { id: "sample-2", vs: "sana", kind: "title", hoursAgo: 73, result: "lost", xiSeed: 23 },
  { id: "sample-1", vs: "nets", kind: "practice", hoursAgo: 75, result: "lost", xiSeed: 24 },
] as const;
