import type { Player } from "./types";

export type Tier = "top" | "elite" | "star" | "solid" | "squad";
const FROM: [Tier, number][] = [["top", 90], ["elite", 80], ["star", 70], ["solid", 60], ["squad", 0]];
export const tierOf = (rating: number): Tier => FROM.find(([, from]) => rating >= from)![0];

export type Rated = { label: "Bat" | "Bowl" | "AR"; value: number };
/** The one rating that stands for the player. Their price follows it. */
export const overallOf = (p: Pick<Player, "role" | "rating">): Rated => ({ label: p.role === "BOWL" ? "Bowl" : p.role === "AR" ? "AR" : "Bat", value: p.rating });

/** Price bands the player list is split into, dearest first. Each is one rating colour: 90s, 80s, 70s, the rest. */
export const BANDS = [
  { name: "Marquee", range: "₹18cr", from: 18 },
  { name: "Match winners", range: "₹10cr to ₹17cr", from: 10 },
  { name: "Regulars", range: "₹4.5cr to ₹9.5cr", from: 4.5 },
  { name: "Bargains", range: "₹4cr and under", from: 0 },
] as const;
export const MARQUEE = BANDS[0].from;
export const bandOf = (priceCr: number) => BANDS.find((b) => priceCr >= b.from)!;
