"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { bowlOvers, figures, performers, scoreText } from "@/lib/match/summary";
import { verb } from "@/lib/match/view";
import { formatOvers, type InningsLog, type Match } from "@/lib/types";

type Props = { inn: InningsLog; match: Match; nextUp: InningsLog; nameOf: (id: string) => string; onNext: () => void };

/** Shown between innings, and before and between Super Overs. */
export function InningsBreak({ inn, match, nextUp, nameOf, onNext }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const team = match[inn.batting].name;
  const up = match[nextUp.batting].name;
  const tied = nextUp.superOver && nextUp.target === null;
  const top = performers(inn, match[inn.batting].order);
  return (
    <section aria-label="Break" className="moment-in flex flex-col gap-4 rounded-md bg-board p-4">
      <div>
        <h2 ref={heading} tabIndex={-1} className="text-4xl outline-none">
          {tied ? "Scores level. Super Over" : `${up} ${verb(up, "needs", "need")} ${nextUp.target} to win`}
        </h2>
        <p className="text-muted">
          {tied ? `One over each. ${up} ${verb(up, "bats", "bat")} first, and two wickets end it.` : (inn.score.wickets === 10 ? `${team} ${verb(team, "is", "are")} all out for ${inn.score.runs} (${formatOvers(inn.score.balls)} ov).` : `${team} ${verb(team, "finishes", "finish")} on ${scoreText(inn.score)} (${formatOvers(inn.score.balls)} ov).`)}
        </p>
      </div>
      {!inn.superOver && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ul>
            {top.batters.map((b) => (
              <li key={b.id} className="flex justify-between gap-3 border-b border-rule py-1.5">
                <span>{nameOf(b.id)}</span>
                <span><strong className="font-semibold">{b.runs}</strong> <span className="text-muted">({b.balls})</span></span>
              </li>
            ))}
          </ul>
          <ul>
            {top.bowlers.map((b) => (
              <li key={b.id} className="flex justify-between gap-3 border-b border-rule py-1.5">
                <span>{nameOf(b.id)}</span>
                <span><strong className="font-semibold">{figures(b)}</strong> <span className="text-muted">({bowlOvers(b)})</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button className="self-start" onClick={onNext}>{nextUp.superOver ? "Start the Super Over" : "Start the chase"}</Button>
    </section>
  );
}
