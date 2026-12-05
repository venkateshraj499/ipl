"use client";

import { groundLine } from "@/components/game/Ground";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Crown } from "@/components/game/Crown";
import { Scoreboard, type Side as BoardSide } from "@/components/game/Scoreboard";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { LoadError, LoadingRows, Notice } from "@/components/ui/States";
import { Countdown } from "@/components/ui/Timer";
import type { GameApi } from "@/lib/api/GameApi";
import { useGame, useLoad } from "@/lib/api/GameProvider";
import { heroLine, howOut, scoreText } from "@/lib/match/summary";
import { resultText, shownInnings, statusText, tossText } from "@/lib/match/view";
import { shortNames } from "@/lib/names";
import { useSettings } from "@/lib/settings";
import { play } from "@/lib/sound";
import type { Decision, InningsLog, Match, Side } from "@/lib/types";
import { Crease } from "./Crease";
import { DecisionCard } from "./DecisionCard";
import { InningsBreak } from "./InningsBreak";
import { Moment } from "./Moment";
import { MatchTabs } from "./Scorecard";
import { Toss } from "./Toss";
import { SPEEDS, usePlayback, type Playback } from "./usePlayback";
import { Worm } from "./Worm";

export function MatchScreen({ id }: { id: string }) {
  const fetch = useCallback((api: GameApi) => api.getMatch(id), [id]);
  const { state, reload } = useLoad<Match>(fetch, false);
  if (state.status === "error") return <LoadError title="The match didn’t load" onRetry={reload} error={state.error} />;
  if (state.status === "loading") return <LoadingRows label="Loading the match" rows={4} />;
  if (!state.data.mine) return <Notice title="This match is over" action={<ButtonLink href={`/result/${id}`}>See the result</ButtonLink>}>It was someone else’s title match. The result and scorecard are on its result page.</Notice>;
  return <MatchReady key={state.data.id} initial={state.data} />;
}

function MatchReady({ initial }: { initial: Match }) {
  const [match, setMatch] = useState(initial);
  const [tossOpen, setTossOpen] = useState(initial.stage !== "play");
  const home = match.kind === "title" ? "/" : "/practice";
  return (
    <div className="pb-28 lg:pb-8">
      <div className="flex h-14 items-center justify-between gap-4">
        <p className="flex min-w-0 items-center gap-2 font-display text-xl font-semibold">
          {match.kind === "title" && <Crown className="size-5 shrink-0 text-crown" />}
          <span className="truncate">{match.kind === "title" ? "Playing for the crown" : "Practice match"}</span>
        </p>
        <Link href={home} className="flex min-h-11 shrink-0 items-center font-semibold text-muted underline decoration-control underline-offset-4 hover:text-chalk">Leave</Link>
      </div>
      {tossOpen ? <Toss match={match} onChange={setMatch} onDone={() => setTossOpen(false)} /> : <Play match={match} onChange={setMatch} />}
    </div>
  );
}

function boardSides(match: Match, innings: InningsLog[]): [BoardSide, BoardSide] {
  const log = match.log!;
  const now = innings.at(-1);
  const superOver = now?.superOver ?? false;
  const order: [Side, Side] = log.innings[0]!.batting === "champion" ? ["champion", "challenger"] : ["challenger", "champion"];
  const side = (role: Side): BoardSide => {
    const main = innings.find((i) => i.batting === role && !i.superOver);
    const so = superOver ? innings.slice(now!.target === null ? -1 : -2).find((i) => i.batting === role) : undefined;
    const label = match.kind === "title" ? (role === "champion" ? "Champion" : "Challenger") : role === "champion" ? "Opponent" : "Your XI";
    return {
      name: match[role].name, role, crown: match.kind === "title",
      score: superOver ? (so?.score ?? null) : (main?.score ?? null),
      batting: now?.batting === role && !now.complete,
      label: superOver && main ? `${label}, ${scoreText(main.score)} in the match` : label,
    };
  };
  return [side(order[0]), side(order[1])];
}

/** Read out at the end of each over and at each wicket, so screen readers aren't flooded. */
function announcement(match: Match, innings: InningsLog[], nameOf: (id: string) => string): string {
  const inn = innings.at(-1);
  const b = inn?.balls.findLast((x) => x.wicket !== null || x.legal === 6);
  if (!inn || !b) return "";
  const score = `${match[inn.batting].name} ${b.score.runs} for ${b.score.wickets}`;
  if (b.wicket) return `Wicket. ${nameOf(b.wicket.out)} ${howOut({ ...b.wicket, bowler: b.bowler }, nameOf)}. ${score}.`;
  return `After ${b.over + 1} overs, ${score}.`;
}

function Play({ match, onChange }: { match: Match; onChange: (m: Match) => void }) {
  const { api } = useGame();
  const log = match.log!;
  const pb = usePlayback(match.id, log, match.outcome !== null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const names = useMemo(() => shortNames(match.players), [match.players]);
  const nameOf = useCallback((id: string) => names.get(id) ?? id, [names]);
  const innings = useMemo(() => shownInnings(log, pb.step, pb.waiting), [log, pb.step, pb.waiting]);
  const sound = useSettings((s) => s.sound);
  const inn = innings.at(-1);
  const ball = pb.step?.kind === "ball" ? inn?.balls.at(-1) : undefined;

  useEffect(() => {
    if (!sound) return;
    if (ball) play(ball.wicket ? "wicket" : ball.batRuns === 6 ? "six" : ball.batRuns === 4 ? "four" : "bat");
    else if (pb.finished && log.result?.winner === "challenger") play("win");
  }, [sound, ball, pb.finished, log.result]);

  const settle = useCallback(() => {
    api.settle(match.id).then((m) => { setFailed(null); onChange(m); }, () => setFailed("The result isn’t confirmed yet. Check your connection."));
  }, [api, match.id, onChange]);
  const won = log.result?.winner === "challenger";
  const mustWait = won && match.kind === "title" && match.outcome === null;
  useEffect(() => {
    if (pb.finished && match.outcome === null && !mustWait) settle();
  }, [pb.finished, match.outcome, mustWait, settle]);

  const decide = useCallback((d: Decision) => {
    setBusy(true);
    api.decide(match.id, d).then((m) => { setFailed(null); onChange(m); }, () => setFailed("Your call didn’t go through. Try again.")).finally(() => setBusy(false));
  }, [api, match.id, onChange]);
  function everyBowler(on: boolean) {
    setBusy(true);
    api.setEveryBowler(match.id, on).then(onChange, () => setFailed("That didn’t save. Try again.")).finally(() => setBusy(false));
  }

  const toCall = log.result === null;
  function skip() {
    if (toCall || match.outcome !== null) pb.skip();
    else setSkipOpen(true);
  }

  const order = inn ? (inn.superOver ? inn.balls.length ? [...new Set(inn.balls.flatMap((b) => [b.striker, b.nonStriker]))] : [] : match[inn.batting].order) : [];
  const fielding = inn ? match[inn.batting === "champion" ? "challenger" : "champion"] : null;
  const point = pb.waiting ? log.pending : null;
  const breakStep = pb.step?.kind === "break" && !point ? pb.step : null;

  return (
    <>
      <p role="status" className="sr-only">{pb.finished ? resultText(match) : announcement(match, innings, nameOf)}</p>
      <h1 className="sr-only">{match.champion.name} v {match.challenger.name}</h1>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <Scoreboard sides={boardSides(match, innings)} status={statusText(match, innings, pb.finished)} ground={match.ground ? groundLine(match.ground) : undefined} />
          {failed && <p role="alert" className="text-ball-text">{failed}</p>}
          {!pb.finished && point && (
            <div className="fixed inset-x-0 bottom-0 z-30 max-h-[70dvh] overflow-y-auto lg:static lg:max-h-none">
              <DecisionCard key={point.key} point={point} nameOf={nameOf} everyBowler={match.everyBowler} onDecide={decide} onEveryBowler={everyBowler} busy={busy} />
            </div>
          )}
          {pb.finished ? (
            <Finished match={match} onConfirm={settle} onReplay={pb.restart} />
          ) : breakStep ? (
            <InningsBreak key={breakStep.innings} inn={log.innings[breakStep.innings]!} nextUp={log.innings[breakStep.innings + 1]!} match={match} nameOf={nameOf} onNext={pb.next} />
          ) : (
            <>
              <Moment inn={inn} order={order} nameOf={nameOf} opening={inn?.superOver ? "The Super Over is about to start." : inn?.target ? "The chase is about to start." : tossText(match)} />
              {inn && (inn.balls.length > 0 || !inn.superOver) && <Crease inn={inn} order={order} nameOf={nameOf} nextBowler={point ? null : (fielding?.overs[0] ?? null)} />}
            </>
          )}
          {!pb.finished && !point && (
            <div className="fixed inset-x-0 bottom-0 z-30 lg:static">
              <Controls pb={pb} toCall={toCall} onSkip={skip} />
            </div>
          )}
          <Worm innings={innings} names={{ champion: match.champion.name, challenger: match.challenger.name }} />
        </div>
        <div className="min-w-0">
          <MatchTabs match={match} innings={innings} nameOf={nameOf} live={!pb.finished} />
        </div>
      </div>
      <Sheet
        open={skipOpen}
        onOpenChange={setSkipOpen}
        title="Skip to the result?"
        description={match.kind === "title" ? "You’ll see who won now. A title win is still confirmed 2 minutes after the first ball, so skipping gives no head start." : "You’ll miss the rest of the match."}
      >
        <div className="flex flex-col gap-3">
          <Button full onClick={() => { setSkipOpen(false); pb.skip(); }}>Skip to result</Button>
          <Button full variant="secondary" onClick={() => setSkipOpen(false)}>Keep watching</Button>
        </div>
      </Sheet>
    </>
  );
}

function Controls({ pb, toCall, onSkip }: { pb: Playback; toCall: boolean; onSkip: () => void }) {
  return (
    <div className="flex items-center gap-2 border-t border-rule bg-board px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:rounded-md lg:border-t-0 lg:pb-3">
      <Button variant="secondary" compact className="w-24" onClick={() => pb.setPaused(!pb.paused)}>{pb.paused ? "Play" : "Pause"}</Button>
      <div role="group" aria-label="Speed" className="flex flex-1 justify-center rounded-md border border-control sm:flex-none">
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={pb.speed === s} onClick={() => pb.setSpeed(s)} className={`min-h-12 flex-1 rounded-sm font-semibold sm:w-14 ${pb.speed === s ? "bg-chalk text-ground" : "hover:bg-board-raised"}`}>
            {s}x
          </button>
        ))}
      </div>
      <Button variant="secondary" compact className="sm:ml-auto" onClick={onSkip}>{toCall ? "Next call" : "Skip"}</Button>
    </div>
  );
}

function Finished({ match, onConfirm, onReplay }: { match: Match; onConfirm: () => void; onReplay: () => void }) {
  const won = match.log!.result!.winner === "challenger";
  const title = match.kind === "title";
  const waiting = match.outcome === null && won && title;
  const star = match.log!.result!.playerOfMatch;
  const p = match.players.find((x) => x.id === star)!;
  const { api } = useGame();
  // Starts the summary now, so it's ready by the time the result page opens.
  useEffect(() => {
    api.getReview(match.id).catch(() => {});
  }, [api, match.id]);
  const doing = heroLine(match.log!.innings, (i) => match[i.batting].order, star);
  return (
    <section aria-label="Result" className="moment-in flex flex-col gap-4 rounded-md bg-board p-4">
      <div>
        <h2 className="text-4xl">{won ? (title ? "You’ve beaten the champion" : "You won") : title ? `${match.champion.name} keeps the crown` : `${match.champion.name} won`}</h2>
        <p className="text-muted">Player of the match: <span className="text-chalk">{p.name}</span>{doing && `, ${doing}`}</p>
      </div>
      {waiting && match.settlesAt !== null && (
        <div className="flex items-center justify-between gap-4 rounded-md border border-rule px-4 py-3">
          <span className="font-medium">The crown is yours in</span>
          <Countdown endsAt={match.settlesAt} label="Time until your title is confirmed" onEnd={onConfirm} />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={`/result/${match.id}`}>See the result</ButtonLink>
        <Button variant="secondary" onClick={onReplay}>Watch again</Button>
      </div>
    </section>
  );
}
