import type { Availability } from "@/lib/rules/team";
import { formatPrice, type Player } from "@/lib/types";
import { Crown } from "./Crown";

export const roleName = { BAT: "Batter", WK: "Keeper", AR: "All-rounder", BOWL: "Bowler" };

export function initials(name: string) {
  const words = name.split(" ");
  return `${words[0]?.[0] ?? ""}${words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""}`;
}

type Props = { player: Player; opponent: string; availability: Availability; onToggle: () => void; onOpen: () => void };

function Rating({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-muted">{label}</span>
      <span className="font-display text-lg font-semibold leading-none">{value}</span>
    </span>
  );
}

export function PlayerCard({ player: p, opponent, availability: a, onToggle, onOpen }: Props) {
  const off = a.state === "blocked" || a.state === "champion";
  const picked = a.state === "picked";
  const style = p.role === "BOWL" || p.role === "AR" ? p.bowling : null;
  return (
    <article className={`flex items-center gap-3 rounded-md px-3 py-3 ${picked ? "bg-board-raised" : "bg-board"}`}>
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full border font-display text-lg font-semibold ${a.state === "champion" ? "border-crown text-crown" : picked ? "border-ball text-ball-text" : "border-rule text-muted"}`}>
        {initials(p.name)}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className={`text-xl ${off ? "text-muted" : ""}`}>
          <button type="button" onClick={onOpen} className="-my-2 min-h-11 text-left underline decoration-transparent underline-offset-4 hover:decoration-control">
            {p.name}
            <span className="sr-only">, details</span>
          </button>
        </h3>
        <p className="text-sm text-muted">
          {roleName[p.role]}, {(style ?? p.spot).toLowerCase()}, {p.country}
          {p.overseas && " (overseas)"}
        </p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-4 text-sm">
          {p.role !== "BOWL" && <Rating label="Bat" value={p.bat} />}
          {p.bowl !== null && !p.partTime && <Rating label="Bowl" value={p.bowl} />}
          {p.bowl !== null && p.partTime && p.role !== "BOWL" && <span className="text-muted">Part-time bowler</span>}
        </p>
        {a.state === "champion" && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-crown"><Crown className="size-3.5 shrink-0 text-crown" />In {opponent}’s XI</p>
        )}
        {a.state === "blocked" && <p className="mt-1 text-sm">{a.reason}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={`font-display text-xl font-semibold ${off ? "text-muted" : ""}`}>{formatPrice(p.priceCr)}</span>
        {!off && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={`${picked ? "Remove" : "Add"} ${p.name}`}
            className={`min-h-11 rounded-md border border-control px-3 font-semibold ${picked ? "text-muted hover:bg-board" : "hover:bg-board-raised"}`}
          >
            {picked ? "Remove" : "Add"}
          </button>
        )}
      </div>
    </article>
  );
}
