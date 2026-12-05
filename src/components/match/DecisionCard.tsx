"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RingTimer } from "@/components/ui/Timer";
import { callSpan } from "@/lib/match/tactics";
import { useSettings } from "@/lib/settings";
import type { BatPoint, BowlPlan, BowlPoint, Decision, DecisionPoint, Intent } from "@/lib/types";

export const INTENT: Record<Intent, string> = { defend: "Defend", balanced: "Balanced", attack: "Attack" };
export const PLAN: Record<BowlPlan, string> = { attack: "Attack", contain: "Contain", variation: "Variation" };
const option = "flex min-h-14 w-full flex-col justify-center rounded-md border px-3 py-2 text-left has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk";
const tone = (on: boolean) => (on ? "border-chalk bg-board-raised" : "border-control hover:bg-board-raised");

type Props = { point: DecisionPoint; nameOf: (id: string) => string; everyBowler: boolean; onDecide: (d: Decision) => void; onEveryBowler: (on: boolean) => void; busy: boolean };

/** One tactical call. When time runs out, whatever is selected is played. */
/** "Overs 7 to 12": a batting or bowling plan lasts until the next call. Picking only the bowler is for one over. */
function when(point: DecisionPoint): string {
  if (point.superOver) return "Super Over";
  const [from, to] = point.kind === "bowl" && point.plans.length === 0 ? [point.over, point.over] : callSpan(point.over);
  return from === to ? `Over ${from + 1}` : `Overs ${from + 1} to ${to + 1}`;
}

export function DecisionCard({ point, nameOf, everyBowler, onDecide, onEveryBowler, busy }: Props) {
  const seconds = useSettings((s) => s.decisionSeconds);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [bowler, setBowler] = useState(point.kind === "bowl" ? point.recommended.bowler : "");
  const [plan, setPlan] = useState<BowlPlan | null>(point.kind === "bowl" ? point.recommended.plan : null);

  useEffect(() => {
    heading.current?.focus();
    const t = setTimeout(() => setEndsAt(seconds > 0 ? Date.now() + seconds * 1000 : null), 0);
    return () => clearTimeout(t);
  }, [seconds]);

  const onEnd = useCallback(() => onDecide(point.kind === "bat" ? point.recommended : { key: point.key, bowler, plan }), [onDecide, point, bowler, plan]);

  return (
    <section aria-label="Your call" className="sheet-in flex flex-col gap-4 rounded-t-md border-t-4 border-ball bg-board p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:rounded-md">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-3xl outline-none">{point.kind === "bat" ? "How will you bat?" : "Who bowls?"}</h2>
          <p className="text-muted">{when(point)}. {point.situation}.</p>
        </div>
        {seconds > 0 && <RingTimer endsAt={endsAt} totalMs={seconds * 1000} onEnd={onEnd} />}
      </div>
      {point.kind === "bat" ? (
        <Batting point={point} onPick={(intent) => onDecide({ key: point.key, intent })} busy={busy} />
      ) : (
        <Bowling
          point={point} nameOf={nameOf} bowler={bowler} plan={plan} onBowler={setBowler} onPlan={setPlan}
          everyBowler={everyBowler} onEveryBowler={onEveryBowler} onConfirm={() => onDecide({ key: point.key, bowler, plan })} busy={busy}
        />
      )}
    </section>
  );
}

function Batting({ point, onPick, busy }: { point: BatPoint; onPick: (i: Intent) => void; busy: boolean }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {point.options.map((o) => {
        const best = o.intent === point.recommended.intent;
        return (
          <li key={o.intent}>
            <button type="button" disabled={busy} onClick={() => onPick(o.intent)} className={`${option} h-full ${tone(best)}`}>
              <span className="flex w-full items-baseline justify-between gap-2 font-semibold">
                {INTENT[o.intent]}
                {best && <span className="text-sm font-normal text-muted">Suggested</span>}
              </span>
              <span className="text-sm text-muted">{o.note}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

type BowlingProps = {
  point: BowlPoint; nameOf: (id: string) => string; bowler: string; plan: BowlPlan | null; onBowler: (id: string) => void; onPlan: (p: BowlPlan) => void;
  everyBowler: boolean; onEveryBowler: (on: boolean) => void; onConfirm: () => void; busy: boolean;
};

function Bowling({ point, nameOf, bowler, plan, onBowler, onPlan, everyBowler, onEveryBowler, onConfirm, busy }: BowlingProps) {
  return (
    <>
      <fieldset>
        <legend className="sr-only">Bowler</legend>
        <div className="grid grid-cols-2 gap-2">
          {point.bowlers.map((b) => (
            <label key={b.id} className={`${option} cursor-pointer ${tone(bowler === b.id)}`}>
              <input type="radio" name="bowler" className="sr-only" checked={bowler === b.id} onChange={() => onBowler(b.id)} />
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold">{nameOf(b.id)}</span>
                {!point.superOver && <span className="shrink-0 text-sm text-muted">{b.left} left</span>}
              </span>
              <span className="text-sm leading-tight text-muted">{b.note}{b.id === point.recommended.bowler && ", planned"}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {point.plans.length > 0 && (
        <fieldset>
          <legend className="pb-1 text-sm text-muted">Plan</legend>
          <div className="grid grid-cols-3 gap-2">
            {point.plans.map((p) => (
              <label key={p.plan} className={`${option} cursor-pointer ${tone(plan === p.plan)}`}>
                <input type="radio" name="plan" className="sr-only" checked={plan === p.plan} onChange={() => onPlan(p.plan)} />
                <span className="font-semibold">{PLAN[p.plan]}</span>
                <span className="text-sm leading-tight text-muted">{p.note}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!point.superOver && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-5 accent-chalk" checked={everyBowler} disabled={busy} onChange={(e) => onEveryBowler(e.target.checked)} />
            Pick every bowler
          </label>
        )}
        <Button className="flex-1 sm:flex-none" disabled={busy} onClick={onConfirm}>Bowl {nameOf(bowler)}</Button>
      </div>
    </>
  );
}
