import { tierOf, type Rated, type Tier } from "@/lib/tiers";

/** The better the player, the bigger the number, with a colour for each level. */
const colour: Record<Tier, string> = { top: "text-top", elite: "text-elite", star: "text-star", solid: "text-solid", squad: "text-squad" };
const onPaper: Record<Tier, string> = { top: "text-top-ink", elite: "text-elite-ink", star: "text-star-ink", solid: "text-ink", squad: "text-ink-muted" };
const size: Record<Tier, string> = { top: "text-5xl", elite: "text-5xl", star: "text-4xl", solid: "text-3xl", squad: "text-2xl" };
const weight: Record<Tier, string> = { top: "font-bold", elite: "font-bold", star: "font-bold", solid: "font-semibold", squad: "font-medium" };
export const barFill: Record<Tier, string> = { top: "bg-top", elite: "bg-elite", star: "bg-star", solid: "bg-solid", squad: "bg-squad" };
export const ratingColour = (value: number, paper = false) => (paper ? onPaper : colour)[tierOf(value)];

type Props = Rated & { paper?: boolean; big?: boolean };

export function Rating({ label, value, paper, big }: Props) {
  const tier = tierOf(value);
  const bigSize = tier === "top" || tier === "elite" ? "text-5xl sm:text-6xl" : "text-4xl sm:text-5xl";
  return (
    <span className={`flex shrink-0 leading-none ${big ? "items-baseline gap-1.5" : "w-14 flex-col items-center"}`}>
      <span className={`font-display leading-none ${weight[tier]} ${ratingColour(value, paper)} ${big ? bigSize : size[tier]}`}>{value}</span>
      <span className={`text-sm ${paper ? "text-ink-muted" : "text-muted"}`}>{label}</span>
    </span>
  );
}
