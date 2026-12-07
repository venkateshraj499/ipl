"use client";

import { useLeague } from "@/lib/api/GameProvider";
import { RIVAL_MIN, rivals, you, type Outcome, type Rival } from "@/lib/league";

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

function Form({ last }: { last: Outcome[] }) {
  return (
    <span className="flex gap-1" aria-label={`Last ${last.length}, newest first: ${last.map((o) => (o === "W" ? "won" : "lost")).join(", ")}`} role="img">
      {last.map((o, i) => (
        <span key={i} aria-hidden className={`grid size-6 place-items-center rounded-sm text-xs font-bold ${o === "W" ? "bg-boundary text-ground" : "border border-ball-text text-ball-text"}`}>{o}</span>
      ))}
    </span>
  );
}

function Tag({ children }: { children: string }) {
  return <span className="rounded-sm border border-chalk px-1.5 text-xs font-bold uppercase">{children}</span>;
}

function crowns(r: Rival) {
  const parts = [r.tookFrom ? `You took the crown from them ${times(r.tookFrom)}` : "", r.lostTo ? `they took it from you ${times(r.lostTo)}` : ""].filter(Boolean);
  if (!parts.length) return null;
  const text = parts.join(", ");
  return text[0]!.toUpperCase() + text.slice(1) + ".";
}

/** Your record against each friend, whichever of you held the crown. */
export function Rivals() {
  const { state } = useLeague();
  if (state.status !== "ready") return null;
  const me = you(state.data);
  if (me === null) return null;
  const { rows, nemesis, bunny } = rivals(state.data, me);
  return (
    <section aria-labelledby="rivals">
      <h2 id="rivals" className="pb-3 text-3xl">Rivals</h2>
      {rows.length === 0 ? (
        <p className="rounded-md bg-board p-5">Your record against each friend shows here once you’ve played them for the crown.</p>
      ) : (
        <>
          <ul className="border-y border-rule">
            {rows.map((r) => {
              const after = `after ${r.played} ${r.played === 1 ? "match" : "matches"}`;
              const lead = r.won > r.lost ? `You lead ${after}.` : r.lost > r.won ? `${r.name} leads ${after}.` : `Level ${after}.`;
              const line = crowns(r);
              return (
                <li key={r.person} className="flex flex-col gap-2 border-b border-rule px-2 py-3 last:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold">{r.name}</span>
                      {r.person === nemesis && <Tag>Nemesis</Tag>}
                      {r.person === bunny && <Tag>Bunny</Tag>}
                    </span>
                    <span className="flex items-center gap-4">
                      <Form last={r.last} />
                      <span className="font-display text-2xl font-semibold"><span className="sr-only">Won </span>{r.won}<span aria-hidden>–</span><span className="sr-only">, lost </span>{r.lost}</span>
                    </span>
                  </div>
                  <p className="text-sm text-muted">
                    {lead} {r.streak.n > 1 ? `${r.streak.outcome === "W" ? "Won" : "Lost"} the last ${r.streak.n}.` : ""} {line}
                  </p>
                </li>
              );
            })}
          </ul>
          {(nemesis !== null || bunny !== null) && <p className="pt-2 text-sm text-muted">Nemesis: the friend who’s beaten you most. Bunny: the one you’ve beaten most. Both need {RIVAL_MIN} matches between you.</p>}
        </>
      )}
    </section>
  );
}
