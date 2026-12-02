"use client";

import { useCallback, useId, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import type { GameApi } from "@/lib/api/GameApi";
import { useLoad } from "@/lib/api/GameProvider";
import { areaName, CLEAR, fixes, parText, phases, verdict, type PhaseScore } from "@/lib/match/review";
import { formatOvers, type LossReview as Review, type Match, type ReviewArea } from "@/lib/types";

type Props = { match: Match; nameOf: (id: string) => string };

/** Shown after a loss: how the teams compare, what cost the match, and what to change. */
export function LossReview({ match, nameOf }: Props) {
  const id = useId();
  const fetch = useCallback((api: GameApi) => api.getReview(match.id), [match.id]);
  const { state, reload } = useLoad<Review>(fetch, false);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <h2 id={id} className="text-4xl">Why you lost</h2>
      {state.status === "loading" && <p role="status" className="flex min-h-64 items-center rounded-md bg-board p-4 text-muted">Replaying both teams to see what cost you.</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3 rounded-md bg-board p-4">
          <p>The review didn’t load.</p>
          <Button variant="secondary" onClick={reload}>Try again</Button>
        </div>
      )}
      {state.status === "ready" && <Ready review={state.data} match={match} nameOf={nameOf} />}
    </section>
  );
}

function Ready({ review, match, nameOf }: Props & { review: Review }) {
  const v = verdict(review, match.champion.name);
  return (
    <>
      <div className="flex max-w-prose flex-col gap-2">
        <p className="font-display text-2xl font-semibold">{v.title}</p>
        <p>{v.text}</p>
        <p>{parText(review, match.champion.name)}</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="How the teams compare" note="The first two columns are average ratings. Runs are what each part gains or loses you a match against theirs, from 600 replays with that part swapped.">
          <Areas areas={review.areas} opponent={match.champion.name} />
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel title="What to change">
            <ol className="flex flex-col gap-3">
              {fixes(review, nameOf).map((f, i) => (
                <li key={f.title} className="flex gap-3">
                  <span aria-hidden className="font-display text-2xl leading-none text-muted">{i + 1}</span>
                  <span><strong className="block font-semibold">{f.title}</strong><span className="text-muted">{f.text}</span></span>
                </li>
              ))}
            </ol>
          </Panel>
          <PhaseTable match={match} />
        </div>
      </div>
    </>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-md bg-board p-4">
      <h3 className="text-2xl">{title}</h3>
      {children}
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  );
}

const cell = "border-b border-rule py-2.5";
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function Areas({ areas, opponent }: { areas: ReviewArea[]; opponent: string }) {
  const max = Math.max(10, ...areas.map((a) => Math.abs(a.runs)));
  return (
    <table className="w-full">
      <thead className="text-sm text-muted">
        <tr>
          <th scope="col" className="pb-1 text-left font-normal">Part of the team</th>
          <th scope="col" className="pb-1 pl-2 text-right font-normal">Yours</th>
          <th scope="col" className="pb-1 pl-2 text-right font-normal">Theirs</th>
          <td aria-hidden className="hidden sm:table-cell" />
          <th scope="col" className="pb-1 pl-2 text-right font-normal">Runs</th>
        </tr>
      </thead>
      <tbody>
        {areas.map((a) => {
          const level = Math.abs(a.runs) < CLEAR;
          return (
            <tr key={a.id}>
              <th scope="row" className={`${cell} text-left font-medium`}>{areaName(a.id)}</th>
              <td className={`${cell} pl-2 text-right`}>{a.yours}</td>
              <td className={`${cell} pl-2 text-right`}>{a.theirs}</td>
              <td aria-hidden className={`${cell} hidden w-2/5 pl-4 sm:table-cell`}>
                <span className="relative block h-2.5">
                  <span className="absolute inset-y-0 left-1/2 w-px bg-control" />
                  <span
                    className={`absolute inset-y-0 ${a.runs < 0 ? "right-1/2 rounded-l-sm bg-crown" : "left-1/2 rounded-r-sm bg-ball"}`}
                    style={{ width: `${(Math.abs(a.runs) / max) * 50}%` }}
                  />
                </span>
              </td>
              <td className={`${cell} pl-2 text-right font-display text-xl font-semibold ${level ? "text-muted" : ""}`}>{signed(a.runs)}</td>
            </tr>
          );
        })}
      </tbody>
      <caption className="caption-bottom pt-2 text-left text-sm text-muted">
        <span className="hidden sm:inline">Gold bars show where {opponent} is ahead, red where you are. </span>Differences under {CLEAR} runs are too small to call.
      </caption>
    </table>
  );
}

const score = (p: PhaseScore, full: number) => `${p.runs}/${p.wickets}${p.balls < full ? ` (${formatOvers(p.balls)})` : ""}`;

function PhaseTable({ match }: { match: Match }) {
  const { lines, worst } = phases(match);
  const balls = [36, 54, 30];
  const w = worst === null ? null : lines[worst]!;
  return (
    <Panel title="Where the match went">
      <p>{w ? `You lost most ground in the ${w.name.toLowerCase()}.` : "No single phase decided it."}</p>
      <table className="w-full">
        <thead className="text-sm text-muted">
          <tr>
            <th scope="col" className="pb-1 pl-2 text-left font-normal">Phase</th>
            <th scope="col" className="pb-1 pl-2 text-right font-normal">You</th>
            <th scope="col" className="px-2 pb-1 text-right font-normal">{match.champion.name}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.name} className={i === worst ? "bg-board-raised" : ""}>
              <th scope="row" className={`${cell} pl-2 text-left font-medium`}>{l.name}</th>
              <td className={`${cell} pl-2 text-right font-semibold`}>{score(l.yours, balls[i]!)}</td>
              <td className={`${cell} px-2 text-right font-semibold`}>{score(l.theirs, balls[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
