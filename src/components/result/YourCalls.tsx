"use client";

import { INTENT, PLAN } from "@/components/match/DecisionCard";
import { callSpan } from "@/lib/match/tactics";
import type { Call, Decision, InningsLog } from "@/lib/types";

const said = (d: Decision, nameOf: (id: string) => string) =>
  "intent" in d ? INTENT[d.intent] : `${nameOf(d.bowler)}${d.plan ? `, ${PLAN[d.plan].toLowerCase()}` : ""}`;
const same = (a: Decision, b: Decision) => said(a, String) === said(b, String);

function when(c: Call, kind: "bat" | "bowl"): string {
  if (c.superOver) return "Super Over";
  if (kind === "bowl" && "bowler" in c.chosen && !c.chosen.plan) return `Over ${c.over + 1}`;
  const [from, to] = callSpan(c.over);
  return from === to ? `Over ${from + 1}` : `Overs ${from + 1} to ${to + 1}`;
}

/** Each call the user made in a tactical match, beside what was suggested. */
export function YourCalls({ innings, nameOf }: { innings: InningsLog[]; nameOf: (id: string) => string }) {
  const calls = innings.flatMap((i) => i.calls ?? []);
  if (!calls.length) return null;
  const followed = calls.filter((c) => same(c.chosen, c.recommended)).length;
  return (
    <section aria-labelledby="calls" className="rounded-md bg-board p-4">
      <h2 id="calls" className="text-3xl">Your calls</h2>
      <p className="text-muted">You went with the suggestion {followed} of {calls.length} times.</p>
      <ol className="mt-3 border-t border-rule">
        {calls.map((c) => {
          const kept = same(c.chosen, c.recommended);
          return (
            <li key={`${c.key}-${c.kind}`} className="grid grid-cols-[8.5rem_1fr] gap-x-3 border-b border-rule py-2 sm:grid-cols-[10rem_1fr]">
              <span className="text-muted">{when(c, c.kind)}<span className="block text-sm">{c.kind === "bat" ? "Batting" : "Bowling"}</span></span>
              <span>
                <span className="font-semibold">{said(c.chosen, nameOf)}</span>
                <span className="block text-sm text-muted">{kept ? "As suggested" : `Suggested: ${said(c.recommended, nameOf)}`}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
