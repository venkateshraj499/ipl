import { xiOf } from "@/lib/names";
import type { Availability } from "@/lib/rules/team";
import { overallOf } from "@/lib/tiers";
import { formatPrice, type Player } from "@/lib/types";
import { PitchIcon } from "./Ground";
import { Crown } from "./Crown";
import { Rating, ratingColour } from "./Rating";

export const roleName = { BAT: "Batter", WK: "Keeper", AR: "All-rounder", BOWL: "Bowler" };

/** What they do, in as few words as possible. */
function job(p: Player): string {
  const style = p.bowling?.toLowerCase();
  if (p.role === "BOWL") return p.bowling ?? "Bowler";
  if (p.role === "AR") return style ? `All-rounder, ${p.partTime ? "part-time " : ""}${style}` : "All-rounder";
  const base = p.role === "WK" ? `Keeper, ${p.spot.toLowerCase()}` : p.spot;
  // A batter who can bowl counts towards the 5 bowlers, so say so.
  return style ? `${base} · part-time ${style}` : base;
}

/** `suits` names the ground when this player is one it helps. */
type Props = { player: Player; opponent: string; availability: Availability; onToggle: () => void; onOpen: () => void; marquee?: boolean; grouped?: boolean; suits?: string | null };

/** One player. Marquee players get a bigger card; a picked player turns to paper, like the team sheet. */
export function PlayerCard({ player: p, opponent, availability: a, onToggle, onOpen, marquee, grouped, suits }: Props) {
  const off = a.state === "blocked" || a.state === "champion";
  const picked = a.state === "picked";
  const main = overallOf(p);
  const Name = grouped ? "h4" : "h3";
  const quiet = picked ? "text-ink-muted" : "text-muted";
  const rating = <Rating {...main} paper={picked} big={marquee} />;
  const price = <span className={`font-display font-semibold leading-none ${marquee ? "text-xl sm:text-2xl" : "text-xl"} ${off ? "text-muted" : ratingColour(main.value, picked)}`}>{formatPrice(p.priceCr)}</span>;
  const button = !off && (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${picked ? "Remove" : "Add"} ${p.name}`}
      className={`grid size-11 shrink-0 place-items-center rounded-md border text-2xl leading-none ${picked ? "border-ink hover:bg-paper-rule" : "border-control hover:border-chalk hover:bg-board"}`}
    >
      <svg aria-hidden viewBox="0 0 16 16" className={`size-4 ${picked ? "rotate-45" : ""}`} stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 2v12M2 8h12" /></svg>
    </button>
  );
  const name = (
    <Name className={`font-display font-semibold leading-tight ${marquee ? "text-2xl" : "text-xl"} ${off ? "text-muted" : ""}`}>
      <button type="button" onClick={onOpen} className="-my-2 min-h-11 text-left underline decoration-transparent underline-offset-4 hover:decoration-current">
        {p.name}
        <span className="sr-only">, details</span>
      </button>
    </Name>
  );
  const about = (
    <>
      <p className={`text-sm ${quiet}`}>
        {job(p)}
      </p>
      {p.role === "AR" && <p className={`text-sm ${off ? "text-muted" : ""}`}>Bat {p.bat}, bowl {p.bowl}</p>}
      {p.overseas && <p className={`text-sm ${off ? "text-muted" : ""}`}>Overseas, {p.country}</p>}
      {suits && !off && <p className={`flex items-center gap-1.5 text-sm ${picked ? "" : "text-boundary"}`}><PitchIcon className="size-3.5 shrink-0" />Suits the {suits}</p>}
      {a.state === "champion" && <p className="flex items-center gap-1.5 text-sm text-crown"><Crown className="size-3.5 shrink-0 text-crown" />In {xiOf(opponent)}</p>}
      {a.state === "blocked" && <p className="text-sm">{a.reason}</p>}
      {picked && <p className="text-sm font-semibold">In your XI</p>}
    </>
  );
  const surface = picked ? "paper" : off ? "border border-rule" : marquee ? "bg-board-raised" : "bg-board";

  if (marquee) {
    return (
      <article className={`flex h-full flex-col gap-1 rounded-md p-3 ${surface}`}>
        <div className="flex h-14 items-center justify-between gap-2">{rating}{price}</div>
        {name}
        <div className="flex flex-1 items-end gap-2"><div className="min-w-0 flex-1 self-start">{about}</div>{button}</div>
      </article>
    );
  }
  return (
    <article className={`flex items-center gap-3 rounded-md py-2 pl-2 pr-3 ${surface}`}>
      {rating}
      <div className="min-w-0 flex-1">{name}{about}</div>
      {price}
      {button || <span className="w-11 shrink-0" />}
    </article>
  );
}
