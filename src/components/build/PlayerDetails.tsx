import { roleName } from "@/components/game/PlayerCard";
import { barFill, Rating, ratingColour } from "@/components/game/Rating";
import { Button } from "@/components/ui/Button";
import { Meter } from "@/components/ui/Meter";
import { Sheet } from "@/components/ui/Sheet";
import { xiOf } from "@/lib/names";
import type { Availability } from "@/lib/rules/team";
import { overallOf, tierOf } from "@/lib/tiers";
import { formatPrice, type Player } from "@/lib/types";

const PHASES = ["Powerplay", "Middle overs", "Death overs"];

function Phases({ title, overall, phase }: { title: string; overall: number; phase: number[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xl">{title}</h3>
      <Meter label="Overall" value={overall} fill={barFill[tierOf(overall)]} />
      {PHASES.map((n, i) => <Meter key={n} label={n} value={phase[i]!} fill={barFill[tierOf(phase[i]!)]} />)}
    </section>
  );
}

/** Leave `availability` out to show a player without the add and remove controls. */
type Props = { player: Player | null; opponent?: string; availability?: Availability; onClose: () => void; onToggle?: (p: Player) => void };

export function PlayerDetails({ player: p, opponent = "the champion", availability: a, onClose, onToggle }: Props) {
  if (!p) return null;
  const c = p.career;
  const hand = p.hand === "L" ? "left-handed" : "right-handed";
  const stats: [string, string | number][] = [
    ["Matches", c.matches],
    ["Seasons", c.from === c.to ? c.from : `${c.from} to ${c.to}`],
    ["Runs", c.runs],
    ...(c.average !== null ? [["Average", c.average] as [string, number]] : []),
    ...(c.strikeRate !== null ? [["Strike rate", c.strikeRate] as [string, number]] : []),
    ...(p.bowl !== null ? ([["Wickets", c.wickets], ["Economy", c.economy ?? "–"]] as [string, string | number][]) : []),
    ["Player of the match", c.awards],
  ];
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={p.name}
      description={`${roleName[p.role]}, ${p.spot.toLowerCase()}, ${hand}${p.bowling ? `, ${p.bowling.toLowerCase()}${p.partTime ? " (part-time)" : ""}` : ""}. ${p.country}${p.overseas ? " (overseas)" : ""}.`}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex shrink-0 items-center gap-3">
            <Rating {...overallOf(p)} big />
            <span className={`font-display text-4xl font-bold ${ratingColour(p.rating)}`}>{formatPrice(p.priceCr)}</span>
          </div>
          {a?.state === "open" && <Button className="whitespace-nowrap" onClick={() => onToggle?.(p)}>Add to XI</Button>}
          {a?.state === "picked" && <Button variant="secondary" className="whitespace-nowrap" onClick={() => onToggle?.(p)}>Remove from XI</Button>}
          {a?.state === "champion" && <span className="text-right text-crown">In {xiOf(opponent)}</span>}
          {a?.state === "blocked" && <span className="text-right">{a.reason}</span>}
        </div>
        {p.role !== "BOWL" && <Phases title="Batting" overall={p.bat} phase={p.batPhase} />}
        {p.bowl !== null && p.bowlPhase && <Phases title="Bowling" overall={p.bowl} phase={p.bowlPhase} />}
        {(p.strengths.length > 0 || p.weaknesses.length > 0) && (
          <section>
            <h3 className="text-xl">Matchups</h3>
            <ul className="mt-2 flex flex-col gap-1">
              {p.strengths.map((s) => <li key={s} className="flex gap-2"><span aria-hidden className="w-4 text-boundary">+</span>{s}</li>)}
              {p.weaknesses.map((s) => <li key={s} className="flex gap-2"><span aria-hidden className="w-4 text-ball-text">−</span>{s}</li>)}
            </ul>
          </section>
        )}
        <section>
          <h3 className="text-xl">IPL career</h3>
          <dl className="mt-2 grid grid-cols-2 gap-x-6">
            {stats.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-rule py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Sheet>
  );
}
