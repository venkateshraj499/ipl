"use client";

import { useState } from "react";
import { Crown } from "@/components/game/Crown";
import { ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { LoadError, LoadingRows } from "@/components/ui/States";
import { useLeague } from "@/lib/api/GameProvider";
import { leaders, POINTS, table, WINDOWS, type Standing, type Window } from "@/lib/league";

/** Points as a scoreboard writes them, with a real minus sign. */
export const signed = (n: number) => (n < 0 ? `−${-n}` : `${n}`);
const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

export function Move({ move }: { move: Standing["move"] }) {
  if (move === null) return null;
  if (move === "new") return <span className="text-xs font-semibold uppercase text-muted">New</span>;
  if (move === 0) return <span className="text-muted"><span aria-hidden>–</span><span className="sr-only">No change since yesterday</span></span>;
  const up = move > 0;
  return (
    <span className={`font-semibold ${up ? "text-boundary" : "text-ball-text"}`}>
      <span aria-hidden>{up ? "▲" : "▼"}{Math.abs(move)}</span>
      <span className="sr-only">{up ? "Up" : "Down"} {places(Math.abs(move))} since yesterday</span>
    </span>
  );
}

/** Name, with a crown for the champion and a marker for the viewer. */
export function Who({ r }: { r: Pick<Standing, "name" | "champion" | "you"> }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {r.champion && <><Crown className="size-4 shrink-0 text-crown" /><span className="sr-only">Champion:</span></>}
      <span className="truncate font-semibold">{r.name}</span>
      {r.you && <span className="shrink-0 rounded-sm bg-chalk px-1.5 text-xs font-bold uppercase text-ground">You</span>}
    </span>
  );
}

function Leader({ title, lead, unit }: { title: string; lead: { names: string[]; value: number } | null; unit: [string, string] }) {
  const names = lead ? (lead.names.length > 2 ? `${lead.names.slice(0, 2).join(", ")} +${lead.names.length - 2}` : lead.names.join(" and ")) : null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-board px-4 py-3 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:p-4">
      <div className="min-w-0">
        <h3 className="font-medium text-muted">{title}</h3>
        <p className="truncate font-display text-2xl font-semibold leading-tight sm:text-3xl">{names ?? <span className="font-body text-base font-normal text-muted">No one yet</span>}</p>
      </div>
      {lead && <p className="shrink-0 text-right sm:text-left"><span className="font-display text-2xl font-bold">{lead.value}</span> <span className="text-muted">{lead.value === 1 ? unit[0] : unit[1]}{lead.names.length > 1 ? " each" : ""}</span></p>}
    </div>
  );
}

const RULES = [
  { points: POINTS.crown, what: "Take the crown", how: "Beat the champion." },
  { points: POINTS.defence, what: "Each defence", how: "Your XI beats a challenger while you hold the crown." },
  { points: POINTS.failed, what: "Each failed attempt", how: "You challenge for the crown and lose. That point goes to the champion." },
];

/** The scoring in full, with the top row worked through as an example. */
function HowPoints({ example: r }: { example: Standing | undefined }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-rule p-4">
      <h3 className="text-xl font-medium">How points work</h3>
      <ul className="grid gap-3 sm:grid-cols-3">
        {RULES.map((x) => (
          <li key={x.what} className="flex items-start gap-3">
            <span className={`min-w-12 rounded-sm px-2 text-center font-display text-2xl font-bold ${x.points > 0 ? "bg-board-raised" : "border border-ball-text text-ball-text"}`}>{x.points > 0 ? `+${x.points}` : signed(x.points)}</span>
            <span>
              <span className="block font-semibold">{x.what}</span>
              <span className="block text-sm text-muted">{x.how}</span>
            </span>
          </li>
        ))}
      </ul>
      {r && (
        <p className="text-sm text-muted">
          For example, {r.name}: {r.crowns} {r.crowns === 1 ? "crown" : "crowns"} × {POINTS.crown} + {r.defences} {r.defences === 1 ? "defence" : "defences"} − {r.failed} failed = <span className="font-semibold text-chalk">{signed(r.points)} points</span>.
        </p>
      )}
    </div>
  );
}

const num = "px-1.5 py-3 text-right font-display text-xl tabular-nums sm:px-2";
const wide = "hidden sm:table-cell";

/** The points table for today, the last 7 days, or all time, led by who took the crown and who defended it most. */
export function PointsTable() {
  const { state, reload } = useLeague();
  const [w, setW] = useState<Window>("week");
  if (state.status === "error") return <LoadError title="The table didn’t load" onRetry={reload} />;
  if (state.status === "loading") return <LoadingRows label="Loading the table" />;
  const rows = table(state.data, w);
  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {(Object.keys(WINDOWS) as Window[]).map((k) => <Chip key={k} label={WINDOWS[k]} selected={w === k} onClick={() => setW(k)} />)}
      </div>

      <section aria-labelledby="leaders" className="flex flex-col gap-3">
        <h2 id="leaders" className="sr-only">Leaders, {WINDOWS[w].toLowerCase()}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Leader title="Most crowns taken" lead={leaders(rows, "crowns")} unit={["crown", "crowns"]} />
          <Leader title="Most defences" lead={leaders(rows, "defences")} unit={["defence", "defences"]} />
          <Leader title="Top of the table" lead={rows[0] && rows[0].points > 0 ? { names: [rows[0].name], value: rows[0].points } : null} unit={["point", "points"]} />
        </div>
      </section>

      <section aria-labelledby="points" className="flex flex-col gap-3">
        <h2 id="points" className="text-3xl">Points table</h2>
        <HowPoints example={rows[0]} />
        {rows.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-md bg-board p-5">
            <p>{w === "today" ? "No title matches yet today. Be the first on today’s table." : "No title matches yet."}</p>
            <ButtonLink href="/" variant="secondary">Challenge for the crown</ButtonLink>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <caption className="sr-only">Points table, {WINDOWS[w].toLowerCase()}, top first</caption>
              <thead>
                <tr className="border-b border-rule text-left text-sm text-muted">
                  <th scope="col" className="w-8 px-1 py-2 text-right font-medium">#</th>
                  {w !== "today" && <th scope="col" className="w-12 px-1 py-2 font-medium"><span className="sr-only">Since yesterday</span></th>}
                  <th scope="col" className="w-full px-2 py-2 font-medium">Player</th>
                  <th scope="col" className={`${wide} px-2 py-2 text-right font-medium`}>Played</th>
                  <th scope="col" className="px-1.5 py-2 text-right font-medium sm:px-2">Crowns</th>
                  <th scope="col" className="px-1.5 py-2 text-right font-medium sm:px-2"><span className="sm:hidden" aria-hidden>Def</span><span className="max-sm:sr-only">Defences</span></th>
                  <th scope="col" className="px-1.5 py-2 text-right font-medium sm:px-2"><span className="sm:hidden" aria-hidden>Fail</span><span className="max-sm:sr-only">Failed</span></th>
                  <th scope="col" className={`${wide} px-2 py-2 text-right font-medium`}>Win %</th>
                  <th scope="col" className="px-1.5 py-2 text-right font-medium sm:px-2">Pts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.person} className={`border-b border-rule last:border-b-0 ${r.you ? "bg-board" : ""}`}>
                    <td className="px-1 py-3 text-right font-display text-xl text-muted">{r.rank}</td>
                    {w !== "today" && <td className="px-1 py-3 text-sm"><Move move={r.move} /></td>}
                    <th scope="row" className="max-w-0 px-2 py-3 text-left font-normal sm:max-w-none">
                      <Who r={r} />
                      <span className="block truncate text-sm text-muted">{r.teamName}</span>
                    </th>
                    <td className={`${num} ${wide}`}>{r.challenges}</td>
                    <td className={num}>{r.crowns}</td>
                    <td className={num}>{r.defences}</td>
                    <td className={num}>{r.failed}</td>
                    <td className={`${num} ${wide}`}>{r.winRate === null ? "–" : `${Math.round(r.winRate * 100)}%`}</td>
                    <td className={`${num} font-bold`}>{signed(r.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-muted">
          {w === "today" ? "Today starts at midnight India time. " : w === "week" ? "Counts the last 7 days, so everyone can catch up. " : ""}Exhibition matches, played after someone else already took the crown, don’t count.
        </p>
      </section>
    </div>
  );
}
