"use client";

import { useCallback, useId, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import type { GameApi } from "@/lib/api/GameApi";
import { useLoad } from "@/lib/api/GameProvider";
import { areaName, CLEAR, fixes, moments, momentText, percent, phases, summary, verdict, type PhaseScore } from "@/lib/match/review";
import { formatOvers, type ChancePoint, type Match, type MatchReview, type ReviewArea } from "@/lib/types";
import { WinChart } from "./WinChart";

type Props = { match: Match; nameOf: (id: string) => string };

/** Shown after every match: what decided it, how likely the result was, and what to change. */
export function Summary({ match, nameOf }: Props) {
  const id = useId();
  const won = match.log!.result!.winner === "challenger";
  const fetch = useCallback((api: GameApi) => api.getReview(match.id), [match.id]);
  const { state, reload } = useLoad<MatchReview>(fetch, false);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <h2 id={id} className="text-4xl">{won ? "Why you won" : "Why you lost"}</h2>
      {state.status === "loading" && <p role="status" className="flex min-h-64 items-center rounded-md bg-board p-4 text-muted">Replaying the match to see what decided it.</p>}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3 rounded-md bg-board p-4">
          <p>The summary didn’t load.</p>
          <Button variant="secondary" onClick={reload}>Try again</Button>
        </div>
      )}
      {state.status === "ready" && <Ready review={state.data} match={match} nameOf={nameOf} won={won} />}
    </section>
  );
}

function Ready({ review, match, nameOf, won }: Props & { review: MatchReview; won: boolean }) {
  const opponent = match.champion.name;
  const { list, turning } = moments(review.chances);
  const others = list.map((m, i) => ({ m, n: i + 1, ...momentText(m, review.chances, match, nameOf) })).filter((x) => x.m !== turning);
  const advice = fixes(review, nameOf);
  return (
    <>
      <p className="font-display text-2xl font-semibold">{verdict(review, opponent, won)}</p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <dl className="flex flex-col gap-5 rounded-md bg-board p-4">
          {summary(review, match, nameOf).map((l) => (
            <div key={l.label} className="flex flex-col gap-1">
              <dt className="flex items-center gap-2 font-display text-xl font-semibold">{l.label}{l.label === "Turning point" && turning && <Mark n={list.indexOf(turning) + 1} />}</dt>
              <dd className="max-w-prose">{l.text}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-6">
          <WinChart chances={review.chances} moments={list} battingFirst={match.log!.innings[0]!.batting} opponent={opponent} />
          {others.length > 0 && (
            <Panel title={others.length > 1 ? "Other big moments" : "The other big moment"}>
              <ul className="flex flex-col gap-3">
                {others.map((x) => (
                  <li key={x.n} className="flex gap-3">
                    <Mark n={x.n} />
                    <span><strong className="block font-semibold">{x.when}</strong><span className="text-muted">{x.what} {x.chance}</span></span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
      <Panel title={won ? "Where your XI is weakest" : "What to change"}>
        <ol className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {advice.map((f, i) => (
            <li key={f.title} className="flex gap-3">
              {advice.length > 1 && <span aria-hidden className="font-display text-2xl leading-none text-muted">{i + 1}</span>}
              <span><strong className="block font-semibold">{f.title}</strong><span className="text-muted">{f.text}</span></span>
            </li>
          ))}
        </ol>
      </Panel>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
          <span className="group-open:hidden">See the numbers</span>
          <span className="hidden group-open:inline">Hide the numbers</span>
        </summary>
        <div className="grid items-start gap-6 pt-3 lg:grid-cols-2">
          <Panel title="How the teams compare" note="The first two columns are average ratings. Runs are what each part gains or loses you a match against theirs, from 600 replays with that part swapped.">
            <Areas areas={review.areas} opponent={opponent} />
          </Panel>
          <div className="flex flex-col gap-6">
            <PhaseTable match={match} won={won} />
            <Panel title="Your chance, over by over" note="At the start of each over the rest of the match is replayed 200 times, with the recommended calls on both sides. Each figure can be a few points out.">
              <Chances chances={review.chances} match={match} />
            </Panel>
          </div>
        </div>
      </details>
    </>
  );
}

/** The number on the chart. */
const Mark = ({ n }: { n: number }) => <span className="grid size-6 shrink-0 place-items-center rounded-full bg-chalk text-sm font-bold text-ground"><span className="sr-only">Marked on the chart: </span>{n}</span>;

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

function PhaseTable({ match, won }: { match: Match; won: boolean }) {
  const { lines, key } = phases(match);
  const balls = [36, 54, 30];
  const k = key === null ? null : lines[key]!;
  return (
    <Panel title="Phase by phase">
      <p>{k ? `You ${won ? "gained" : "lost"} most in the ${k.name.toLowerCase()}.` : "No single phase decided it."}</p>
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
            <tr key={l.name} className={i === key ? "bg-board-raised" : ""}>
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

function Chances({ chances, match }: { chances: ChancePoint[]; match: Match }) {
  const bats = (k: number) => (match.log!.innings[k]!.batting === "challenger" ? "You bat" : `${match.champion.name} bats`);
  const rows = Array.from({ length: 20 }, (_, o) => [0, 1].map((k) => chances.find((c) => c.innings === k && c.over === o)));
  return (
    <table className="w-full">
      <thead className="text-sm text-muted">
        <tr>
          <th scope="col" className="pb-1 text-left font-normal">Before over</th>
          <th scope="col" className="pb-1 pl-2 text-right font-normal">{bats(0)}</th>
          <th scope="col" className="pb-1 pl-2 text-right font-normal">{bats(1)}</th>
        </tr>
      </thead>
      <tbody>
        {rows.filter((r) => r.some(Boolean)).map((r, i) => (
          <tr key={i}>
            <th scope="row" className="border-b border-rule py-1 text-left font-medium">{i + 1}</th>
            {r.map((c, k) => <td key={k} className="border-b border-rule py-1 pl-2 text-right font-semibold">{c ? percent(c.chance) : "–"}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
