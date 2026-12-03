import type { Player } from "./types";

export type Tier = "top" | "elite" | "star" | "solid" | "squad";
const FROM: [Tier, number][] = [["top", 90], ["elite", 80], ["star", 70], ["solid", 60], ["squad", 0]];
export const tierOf = (rating: number): Tier => FROM.find(([, from]) => rating >= from)![0];

export type Rated = { label: "Bat" | "Bowl"; value: number };
/** What a player is picked for first, then anything else they do well enough to be rated. */
export function ratingsOf(p: Pick<Player, "role" | "bat" | "bowl" | "partTime">): Rated[] {
  const bat: Rated = { label: "Bat", value: p.bat };
  if (p.bowl === null || (p.partTime && p.role !== "BOWL")) return [bat];
  const bowl: Rated = { label: "Bowl", value: p.bowl };
  if (p.role === "BOWL") return [bowl];
  return bowl.value > bat.value ? [bowl, bat] : [bat, bowl];
}

/** Price bands the player list is split into, dearest first. */
export const BANDS = [
  { name: "Marquee", range: "₹12cr and up", from: 12 },
  { name: "Match winners", range: "₹8cr to ₹11.5cr", from: 8 },
  { name: "Regulars", range: "₹5cr to ₹7.5cr", from: 5 },
  { name: "Bargains", range: "Under ₹5cr", from: 0 },
] as const;
export const MARQUEE = BANDS[0].from;
export const bandOf = (priceCr: number) => BANDS.find((b) => priceCr >= b.from)!;
