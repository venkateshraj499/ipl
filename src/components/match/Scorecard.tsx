"use client";

import { Tabs } from "radix-ui";
import { BallMark } from "@/components/game/BallStrip";
import { Crown } from "@/components/game/Crown";
import { bowlOvers, howOut, overTotals, scorecard, scoreText } from "@/lib/match/summary";
import { formatOvers, type InningsLog, type Match, type Side } from "@/lib/types";

const tab = "min-h-11 flex-1 border-b-2 border-transparent font-semibold text-muted data-[state=active]:border-chalk data-[state=active]:text-chalk";
const num = "px-1.5 py-1.5 text-right";

function InningsCard({ inn, match, nameOf, live }: { inn: InningsLog; match: Match; nameOf: (id: string) => string; live: boolean }) {
  const team = match[inn.batting];
  const c = scorecard(inn.balls, team.order);
  return (
    <section className={`border-l-4 pl-3 ${inn.batting === "champion" ? "border-crown" : "border-ball"}`}>
      <h3 className="flex items-baseline justify-between gap-3 pb-1 text-2xl">
        <span className="min-w-0 truncate">{team.name}{inn.superOver && <span className="text-lg text-muted"> Super Over</span>}</span>
        <span className="shrink-0">{scoreText(c.score)} <span className="text-lg text-muted">({formatOvers(c.score.balls)})</span></span>
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted"><th scope="col" className="py-1.5 text-left font-normal">Batter</th>{[["R", "Runs"], ["B", "Balls"], ["4s", "Fours"], ["6s", "Sixes"]].map(([h, full]) => <th key={h} scope="col" abbr={full} className={`${num} font-normal`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {c.batting.map((b) => (
              <tr key={b.id} className="border-t border-rule">
                <th scope="row" className="py-1.5 pr-2 text-left font-medium">
                  {nameOf(b.id)}
                  <span className="block font-normal text-muted">{b.wicket ? howOut(b.wicket, nameOf) : live && b.atCrease ? "batting" : "not out"}</span>
                </th>
                <td className={`${num} font-semibold`}>{b.runs}</td><td className={num}>{b.balls}</td><td className={num}>{b.fours}</td><td className={num}>{b.sixes}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-y border-rule py-1.5 text-sm">Extras {c.extras}</p>
        {!inn.superOver && c.yetToBat.length > 0 && <p className="py-1.5 text-sm text-muted">{inn.complete ? "Did not bat" : "Yet to bat"}: {c.yetToBat.map(nameOf).join(", ")}</p>}
        {c.bowling.length > 0 && (
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-muted"><th scope="col" className="py-1.5 text-left font-normal">Bowler</th>{[["O", "Overs"], ["R", "Runs"], ["W", "Wickets"], ["Econ", "Economy"]].map(([h, full]) => <th key={h} scope="col" abbr={full} className={`${num} font-normal`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {c.bowling.map((b) => (
                <tr key={b.id} className="border-t border-rule">
                  <th scope="row" className="py-1.5 text-left font-medium">{nameOf(b.id)}</th>
                  <td className={num}>{bowlOvers(b)}</td><td className={num}>{b.runs}</td><td className={`${num} font-semibold`}>{b.wickets}</td><td className={num}>{b.balls ? ((6 * b.runs) / b.balls).toFixed(1) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {c.falls.length > 0 && <p className="border-t border-rule py-1.5 text-sm text-muted">Fall of wickets: {c.falls.map((f) => `${f.runs}/${f.wickets} ${nameOf(f.id)} (${formatOvers(f.balls)})`).join(", ")}</p>}
      </div>
    </section>
  );
}

function Commentary({ innings, match, nameOf, limit }: { innings: InningsLog[]; match: Match; nameOf: (id: string) => string; limit: number }) {
  const balls = innings.flatMap((inn) => inn.balls.map((b) => ({ b, inn }))).reverse().slice(0, limit);
  if (!balls.length) return <p className="py-4 text-muted">The first ball is about to be bowled.</p>;
  return (
    <ol className="flex flex-col">
      {balls.map(({ b, inn }, i) => (
        <li key={balls.length - i} className="flex items-start gap-3 border-b border-rule py-2">
          <span className="w-10 shrink-0 pt-1.5 text-right text-sm text-muted">{b.over}.{b.legal}</span>
          <BallMark ball={b.ball} />
          <p className="min-w-0 pt-1.5">
            <span className="text-muted">{nameOf(b.bowler)} to {nameOf(b.striker)}. </span>{b.text}
            {b.milestone && <strong className="block font-semibold">{b.milestone}.</strong>}
            {b.legal === 6 && <span className="block text-sm text-muted">{match[inn.batting].name} {scoreText(b.score)} after {b.over + 1}</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Overs({ innings, names, crown }: { innings: InningsLog[]; names: Record<Side, string>; crown: boolean }) {
  const main = innings.filter((i) => !i.superOver);
  const rows = main.map((i) => overTotals(i.balls));
  const count = Math.max(0, ...rows.map((r) => r.length));
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-muted">
          <th scope="col" className="py-1.5 text-left font-normal">Over</th>
          {main.map((i) => <th key={i.batting} scope="col" className="py-1.5 text-right font-normal">{crown && i.batting === "champion" && <Crown className="mr-1 inline size-3.5 text-crown" />}{names[i.batting]}</th>)}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: count }, (_, o) => (
          <tr key={o} className="border-t border-rule">
            <th scope="row" className="py-1.5 text-left font-medium">{o + 1}</th>
            {rows.map((r, k) => {
              const x = r[o];
              return <td key={k} className="py-1.5 text-right">{x ? <><span className="text-muted">{x.runs} {x.runs === 1 ? "run" : "runs"}{x.wickets > 0 && `, ${x.wickets} wkt`}</span> <span className="inline-block w-10 font-semibold">{x.total}</span></> : ""}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Props = { match: Match; innings: InningsLog[]; nameOf: (id: string) => string; live: boolean };

/** Scorecard, commentary and over table for the innings shown so far. */
export function MatchTabs({ match, innings, nameOf, live }: Props) {
  const names = { champion: match.champion.name, challenger: match.challenger.name };
  return (
    <Tabs.Root defaultValue="card" className="rounded-md bg-board px-4 pb-4">
      <Tabs.List aria-label="Match details" className="flex border-b border-rule">
        <Tabs.Trigger value="card" className={tab}>Scorecard</Tabs.Trigger>
        <Tabs.Trigger value="balls" className={tab}>Commentary</Tabs.Trigger>
        <Tabs.Trigger value="overs" className={tab}>Overs</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="card" className="flex flex-col gap-6 pt-4">
        {[...innings].reverse().map((inn, i) => <InningsCard key={innings.length - i} inn={inn} match={match} nameOf={nameOf} live={live && i === 0 && !inn.complete} />)}
      </Tabs.Content>
      <Tabs.Content value="balls" className="pt-2"><Commentary innings={innings} match={match} nameOf={nameOf} limit={live ? 30 : 400} /></Tabs.Content>
      <Tabs.Content value="overs" className="pt-2"><Overs innings={innings} names={names} crown={match.kind === "title"} /></Tabs.Content>
    </Tabs.Root>
  );
}
