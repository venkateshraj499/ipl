"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { applyChoice, choiceFor, MAX_OVERS, oversBowled, PHASES, phaseOf } from "@/lib/rules/lineup";
import type { Player } from "@/lib/types";

type Props = { overs: string[]; xi: Player[]; names: Map<string, string>; onChange: (overs: string[]) => void };

const PHASE_SHORT = ["Powerplay", "Middle", "Death"];

function Pips({ used }: { used: number }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`${used} of ${MAX_OVERS} overs`}>
      {Array.from({ length: MAX_OVERS }, (_, i) => <span key={i} className={`h-2 w-4 rounded-sm ${i < used ? "bg-chalk" : "border border-control"}`} />)}
    </span>
  );
}

export function BowlingTab({ overs, xi, names, onChange }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const bowlers = xi.filter((p) => p.bowlPhase).sort((a, b) => oversBowled(overs, b.id) - oversBowled(overs, a.id) || b.bowl! - a.bowl!);
  const nameOf = (id: string) => names.get(id) ?? id;

  function choose(id: string) {
    if (open === null) return;
    const c = choiceFor(overs, open, id);
    setSaid(c.kind === "swap" ? `${nameOf(id)} bowls over ${open + 1}. ${nameOf(overs[open]!)} takes over ${c.with + 1}.` : `${nameOf(id)} bowls over ${open + 1}.`);
    onChange(applyChoice(overs, open, id));
    setOpen(null);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="flex flex-col gap-6">
        <p role="status" className="min-h-6 text-muted">{said || "Tap an over to change its bowler."}</p>
        {PHASES.map((ph) => (
          <section key={ph.name} aria-labelledby={`ph-${ph.from}`}>
            <h2 id={`ph-${ph.from}`} className="pb-2 text-2xl">
              {ph.name} <span className="text-lg font-medium text-muted">{ph.from + 1} to {ph.to}</span>
            </h2>
            <ol className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {overs.slice(ph.from, ph.to).map((id, k) => {
                const o = ph.from + k;
                return (
                  <li key={o}>
                    <button type="button" onClick={() => setOpen(o)} className="flex min-h-16 w-full flex-col items-start justify-center rounded-md bg-board px-3 text-left hover:bg-board-raised">
                      <span className="font-display text-lg leading-none text-muted"><span className="sr-only">Over </span>{o + 1}</span>
                      <span className="w-full truncate font-medium"><span className="sr-only">, </span>{nameOf(id)}<span className="sr-only">. Change bowler</span></span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <section aria-labelledby="bowlers" className="lg:pt-12">
        <h2 id="bowlers" className="pb-2 text-2xl">Your bowlers</h2>
        <table className="w-full rounded-md bg-board text-sm">
          <thead>
            <tr className="text-muted">
              <th scope="col" className="px-3 py-2 text-left font-normal">Bowler</th>
              {PHASE_SHORT.map((n) => <th key={n} scope="col" className="px-1 py-2 text-right font-normal">{n}</th>)}
              <th scope="col" className="px-3 py-2 text-right font-normal">Overs</th>
            </tr>
          </thead>
          <tbody>
            {bowlers.map((p) => (
              <tr key={p.id} className="border-t border-rule">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {nameOf(p.id)}
                  <span className="block font-normal text-muted">{p.bowling}{p.partTime && ", part-time"}</span>
                </th>
                {p.bowlPhase!.map((r, i) => <td key={i} className="px-1 text-right font-display text-xl font-semibold">{r}</td>)}
                <td className="px-3"><span className="flex justify-end"><Pips used={oversBowled(overs, p.id)} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pt-2 text-sm text-muted">Ratings out of 100 by phase. Each bowler can bowl 4 overs, never two in a row.</p>
      </section>

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)} title={open === null ? "" : `Over ${open + 1}`} description={open === null ? "" : `${PHASES[phaseOf(open)]!.name}. Choose who bowls.`}>
        {open !== null && (
          <ul className="flex flex-col gap-2">
            {[...bowlers].sort((a, b) => b.bowlPhase![phaseOf(open)]! - a.bowlPhase![phaseOf(open)]!).map((p) => {
              const c = choiceFor(overs, open, p.id);
              const used = oversBowled(overs, p.id);
              const note = c.kind === "current" ? "Bowling this over" : c.kind === "blocked" ? c.reason : c.kind === "swap" ? `Swaps with over ${c.with + 1}` : `${MAX_OVERS - used} ${MAX_OVERS - used === 1 ? "over" : "overs"} left`;
              const off = c.kind === "blocked";
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={off}
                    aria-pressed={c.kind === "current"}
                    onClick={() => (c.kind === "current" ? setOpen(null) : choose(p.id))}
                    className={`flex min-h-16 w-full items-center gap-3 rounded-md border px-3 py-2 text-left ${c.kind === "current" ? "border-chalk" : off ? "border-rule" : "border-control hover:bg-board-raised"}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium ${off ? "text-muted" : ""}`}>{p.name}</span>
                      <span className="block text-sm text-muted">{p.bowling}{p.partTime && ", part-time"}</span>
                    </span>
                    <span className="text-right text-sm">
                      <span className={`block font-display text-xl font-semibold leading-none ${off ? "text-muted" : ""}`}><span className="sr-only">Rating </span>{p.bowlPhase![phaseOf(open)]}</span>
                      {note}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
