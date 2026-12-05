"use client";

import { Tabs } from "radix-ui";
import { BallMark } from "@/components/game/BallStrip";
import { Crown } from "@/components/game/Crown";
import { bowlOvers, howOut, overTotals, runsText, scorecard, scoreLine, scoreText, spell, strikeRate, type BowlLine, type Extras } from "@/lib/match/summary";
import { formatOvers, type BallEvent, type InningsLog, type Match, type Side } from "@/lib/types";

const tab = "min-h-11 flex-1 border-b-2 border-transparent font-semibold text-muted data-[state=active]:border-chalk data-[state=active]:text-chalk";
const num = "px-1.5 py-1.5 text-right";

/** "11 (b 1, lb 3, w 6, nb 1)", leaving out the kinds there were none of. */
const extrasText = (e: Extras) => {
  const parts = (["b", "lb", "w", "nb"] as const).filter((k) => e[k] > 0).map((k) => `${k} ${e[k]}`);
  return parts.length ? `${e.total} (${parts.join(", ")})` : `${e.total}`;
};

function InningsCard({ inn, match, nameOf, live }: { inn: InningsLog; match: Match; nameOf: (id: string) => string; live: boolean }) {
  const team = match[inn.batting];
  const c = scorecard(inn.balls, team.order);
  const rate = c.score.balls ? ((6 * c.score.runs) / c.score.balls).toFixed(2) : "0.00";
  return (
    <section className={`border-l-4 pl-3 ${inn.batting === "champion" ? "border-crown" : "border-ball"}`}>
      <h3 className="flex items-baseline justify-between gap-3 pb-1 text-2xl">
        <span className="min-w-0 truncate">{team.name}{inn.superOver && <span className="text-lg text-muted"> Super Over</span>}</span>
        <span className="shrink-0">{scoreLine(c.score)} <span className="text-lg text-muted">({formatOvers(c.score.balls)} ov)</span></span>
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted"><th scope="col" className="py-1.5 text-left font-normal">Batter</th>{[["R", "Runs"], ["B", "Balls"], ["4s", "Fours"], ["6s", "Sixes"], ["SR", "Strike rate"]].map(([h, full]) => <th key={h} scope="col" abbr={full} className={`${num} font-normal`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {c.batting.map((b) => (
              <tr key={b.id} className="border-t border-rule">
                <th scope="row" className="py-1.5 pr-2 text-left font-medium">
                  {nameOf(b.id)}
                  <span className="block font-normal text-muted">{b.wicket ? howOut(b.wicket, nameOf) : live && b.atCrease ? "batting" : "not out"}</span>
                </th>
                <td className={`${num} font-semibold`}>{b.runs}</td><td className={num}>{b.balls}</td><td className={num}>{b.fours}</td><td className={num}>{b.sixes}</td><td className={num}>{strikeRate(b.runs, b.balls)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-rule py-1.5 text-sm">Extras {extrasText(c.extras)}</p>
        <p className="border-y border-rule py-1.5 text-sm font-semibold">
          Total {scoreLine(c.score)} <span className="font-normal text-muted">({formatOvers(c.score.balls)} ov, RR {rate})</span>
        </p>
        {!inn.superOver && c.yetToBat.length > 0 && <p className="py-1.5 text-sm text-muted">{inn.complete ? "Did not bat" : "Yet to bat"}: {c.yetToBat.map(nameOf).join(", ")}</p>}
        {c.falls.length > 0 && <p className="border-b border-rule py-1.5 text-sm text-muted">Fall of wickets: {c.falls.map((f) => `${f.wickets}-${f.runs} (${nameOf(f.id)}, ${formatOvers(f.balls)} ov)`).join(", ")}</p>}
        {c.bowling.length > 0 && (
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-muted"><th scope="col" className="py-1.5 text-left font-normal">Bowler</th>{[["O", "Overs"], ["M", "Maidens"], ["R", "Runs"], ["W", "Wickets"], ["Econ", "Economy"]].map(([h, full]) => <th key={h} scope="col" abbr={full} className={`${num} font-normal`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {c.bowling.map((b) => (
                <tr key={b.id} className="border-t border-rule">
                  <th scope="row" className="py-1.5 text-left font-medium">{nameOf(b.id)}</th>
                  <td className={num}>{bowlOvers(b)}</td><td className={num}>{b.maidens}</td><td className={num}>{b.runs}</td><td className={`${num} font-semibold`}>{b.wickets}</td><td className={num}>{b.balls ? ((6 * b.runs) / b.balls).toFixed(1) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

type Said = { b: BallEvent; inn: InningsLog; out: string | null; endOfOver: string | null };

/** Each ball with what a scorer adds after it: how a batter got out, and the end-of-over summary. */
function commentary(innings: InningsLog[], match: Match, nameOf: (id: string) => string): Said[] {
  const out: Said[] = [];
  for (const inn of innings) {
    const made = new Map<string, { runs: number; balls: number }>();
    const bowlers = new Map<string, BowlLine>();
    let overRuns = 0, overConceded = 0, overLegal = 0;
    for (const b of inn.balls) {
      const bat = made.get(b.striker) ?? { runs: 0, balls: 0 };
      bat.runs += b.batRuns;
      if (b.ball !== "wd") bat.balls++;
      made.set(b.striker, bat);
      const w = bowlers.get(b.bowler) ?? { id: b.bowler, balls: 0, runs: 0, wickets: 0, dots: 0, maidens: 0 };
      const bye = b.ball === "b" || b.ball === "lb";
      const legal = b.ball !== "wd" && !b.ball.startsWith("nb");
      if (legal) { w.balls++; overLegal++; }
      w.runs += bye ? 0 : b.runs;
      overConceded += bye ? 0 : b.runs;
      overRuns += b.runs;
      if (b.wicket && b.wicket.kind !== "run out") w.wickets++;
      bowlers.set(b.bowler, w);
      let gone: string | null = null;
      if (b.wicket) {
        const x = made.get(b.wicket.out) ?? { runs: 0, balls: 0 };
        gone = `${nameOf(b.wicket.out)} ${howOut({ ...b.wicket, bowler: b.bowler }, nameOf)} ${x.runs} (${x.balls})`;
      }
      let end: string | null = null;
      if (b.legal === 6 && legal) {
        if (overLegal === 6 && overConceded === 0) w.maidens++;
        end = `End of over ${b.over + 1}: ${overConceded > 0 ? runsText(overRuns) : overRuns > 0 ? `maiden, ${runsText(overRuns)} in byes` : "maiden"}. ${match[inn.batting].name} ${scoreText(b.score)}. ${nameOf(b.bowler)} ${spell(w)}`;
        overRuns = 0; overConceded = 0; overLegal = 0;
      }
      out.push({ b, inn, out: gone, endOfOver: end });
    }
  }
  return out;
}

function Commentary({ innings, match, nameOf, limit }: { innings: InningsLog[]; match: Match; nameOf: (id: string) => string; limit: number }) {
  const balls = commentary(innings, match, nameOf).reverse().slice(0, limit);
  if (!balls.length) return <p className="py-4 text-muted">The first ball is about to be bowled.</p>;
  return (
    <ol className="flex flex-col">
      {balls.map(({ b, out, endOfOver }, i) => (
        <li key={balls.length - i} className="flex items-start gap-3 border-b border-rule py-2">
          <span className="w-10 shrink-0 pt-1.5 text-right text-sm text-muted">{b.over}.{b.legal}</span>
          <BallMark ball={b.ball} />
          <p className="min-w-0 pt-1.5">
            <span className="text-muted">{nameOf(b.bowler)} to {nameOf(b.striker)}. </span>{b.text}
            {out && <strong className="block font-semibold">{out}</strong>}
            {b.milestone && <strong className="block font-semibold">{b.milestone}.</strong>}
            {endOfOver && <span className="block text-sm text-muted">{endOfOver}</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Overs({ innings, names, crown, nameOf }: { innings: InningsLog[]; names: Record<Side, string>; crown: boolean; nameOf: (id: string) => string }) {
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
          <tr key={o} className="border-t border-rule align-top">
            <th scope="row" className="py-1.5 text-left font-medium">{o + 1}</th>
            {rows.map((r, k) => {
              const x = r[o];
              return (
                <td key={k} className="py-1.5 text-right">
                  {x && (
                    <>
                      <span className="text-muted">{runsText(x.runs)}{x.wickets > 0 && `, ${x.wickets} ${x.wickets === 1 ? "wkt" : "wkts"}`}</span>{" "}
                      <span className="inline-block min-w-12 font-semibold">{scoreText(x.score)}</span>
                      <span className="block truncate text-xs text-muted">{nameOf(x.bowler)}</span>
                    </>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Props = { match: Match; innings: InningsLog[]; nameOf: (id: string) => string; live: boolean };

/** Scorecard, commentary and over table for the innings shown so far. A finished match reads in match order; a live one shows the latest innings first. */
export function MatchTabs({ match, innings, nameOf, live }: Props) {
  const names = { champion: match.champion.name, challenger: match.challenger.name };
  const cards = live ? [...innings].reverse() : innings;
  return (
    <Tabs.Root defaultValue="card" className="rounded-md bg-board px-4 pb-4">
      <Tabs.List aria-label="Match details" className="flex border-b border-rule">
        <Tabs.Trigger value="card" className={tab}>Scorecard</Tabs.Trigger>
        <Tabs.Trigger value="balls" className={tab}>Commentary</Tabs.Trigger>
        <Tabs.Trigger value="overs" className={tab}>Overs</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="card" className="flex flex-col gap-6 pt-4">
        {cards.map((inn) => {
          const k = innings.indexOf(inn);
          return <InningsCard key={k} inn={inn} match={match} nameOf={nameOf} live={live && k === innings.length - 1 && !inn.complete} />;
        })}
      </Tabs.Content>
      <Tabs.Content value="balls" className="pt-2"><Commentary innings={innings} match={match} nameOf={nameOf} limit={live ? 30 : 400} /></Tabs.Content>
      <Tabs.Content value="overs" className="pt-2"><Overs innings={innings} names={names} crown={match.kind === "title"} nameOf={nameOf} /></Tabs.Content>
    </Tabs.Root>
  );
}
