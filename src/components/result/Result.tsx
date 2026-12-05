"use client";

import { groundOf } from "@/lib/match/grounds";
import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Crown } from "@/components/game/Crown";
import { Scoreboard, type Side as BoardSide } from "@/components/game/Scoreboard";
import { MatchTabs } from "@/components/match/Scorecard";
import { playbackKey } from "@/components/match/usePlayback";
import { Worm } from "@/components/match/Worm";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice } from "@/components/ui/States";
import { Countdown } from "@/components/ui/Timer";
import type { GameApi } from "@/lib/api/GameApi";
import { useGame, useLoad } from "@/lib/api/GameProvider";
import { bowlOvers, figures, heroLine, performers } from "@/lib/match/summary";
import { resultText, tossText } from "@/lib/match/view";
import { shortNames } from "@/lib/names";
import { withVs } from "@/lib/routes";
import { TITLE_RULES } from "@/lib/rules/title";
import type { Match, Side } from "@/lib/types";
import { TeamNameSheet } from "@/components/shell/TeamNameSheet";
import { ShareSheet } from "./ShareSheet";
import { Summary } from "./Summary";
import { YourCalls } from "./YourCalls";

export function Result({ id }: { id: string }) {
  const fetch = useCallback((api: GameApi) => api.getMatch(id), [id]);
  const { state, reload } = useLoad<Match>(fetch);
  if (state.status === "error") return <LoadError title="The result didn’t load" onRetry={reload} error={state.error} />;
  if (state.status === "loading") return <LoadingRows label="Loading the result" rows={4} />;
  const m = state.data;
  if (!m.log?.result) return <Notice title="This match isn’t over" action={<ButtonLink href={`/match/${id}`}>Return to the match</ButtonLink>}>The result appears here when it is.</Notice>;
  return <ResultReady match={m} />;
}

type Words = { title: string; text: string; tone: "win" | "plain" };

function words(m: Match): Words {
  const won = m.log!.result!.winner === "challenger";
  const { name } = m.champion;
  const by = resultText(m);
  const ground = m.ground ? groundOf(m.ground).name : null;
  const at = ground ? ` at the ${ground}` : "";
  const home = ground ? `the ${ground}` : "the crown";
  if (m.kind === "practice") return { title: won ? "Practice won" : "Practice lost", text: `${by}. Nothing was at stake.`, tone: "plain" };
  if (!m.mine) {
    // A friend's match, opened from a shared link.
    if (m.outcome === "exhibition") return { title: "Exhibition match", text: `${by}. Someone else took the crown first, so it didn’t count.`, tone: "plain" };
    if (won) return { title: "Dethroned!", text: `${by}. ${m.challenger.name} took the crown from ${name}${at}.`, tone: "plain" };
    return { title: "Crown defended", text: `${by}. ${name} defended ${home}: title defence number ${m.defencesBefore + 1}.`, tone: "plain" };
  }
  if (m.outcome === "exhibition") return { title: "Crown already taken", text: `Someone else beat ${name} while you were playing, so this match doesn’t count.${TITLE_RULES.limitAttempts ? " Your attempt is back." : ""} ${by}.`, tone: "plain" };
  if (won && m.outcome === null) return { title: `You’ve beaten ${name}`, text: `${by}.`, tone: "plain" };
  if (won) return { title: "Dethroned!", text: `${by}. You won${at}, and you’re the new No. 1. Now choose where you defend it.`, tone: "win" };
  const n = m.defencesBefore + 1;
  return { title: "Crown defended", text: `${by}. ${name} defended ${home}: that’s title defence number ${n}.`, tone: "plain" };
}

function sides(m: Match): [BoardSide, BoardSide] {
  const side = (role: Side): BoardSide => ({
    name: m[role].name, role, batting: false, crown: m.kind === "title",
    score: m.log!.innings.find((i) => i.batting === role && !i.superOver)!.score,
    label: m.kind === "title" ? (role === "champion" ? "Champion" : "Challenger") : role === "champion" ? "Opponent" : "Your XI",
  });
  const first = m.log!.innings[0]!.batting;
  return [side(first), side(first === "champion" ? "challenger" : "champion")];
}

/** The one full-screen moment in the game: the title changing hands. Shown once per win. */
function CrownMoment({ match, onShare }: { match: Match; onShare: () => void }) {
  const key = `cricket-crown-seen-${match.id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
      } catch {
        // Storage blocked: show it.
      }
      setOpen(true);
    }, 0);
    return () => clearTimeout(t);
  }, [key]);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Content className="overlay-in fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-ground p-6 text-center">
          <Crown className="crown-drop size-40 text-crown sm:size-56" />
          <div className="rise flex flex-col items-center gap-3" style={{ animationDelay: "650ms" }}>
            <Dialog.Title className="font-display text-7xl font-bold leading-[0.95] sm:text-8xl">You’re No. 1</Dialog.Title>
            <Dialog.Description className="max-w-md text-lg">You took the crown from {match.champion.name}. Now choose the ground you defend it on, and the XI to defend with.</Dialog.Description>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              {match.outcome === "won" && <ButtonLink href="/defend">Prepare your ground</ButtonLink>}
              <Button variant="secondary" onClick={() => { setOpen(false); onShare(); }}>Share your win</Button>
              <Dialog.Close asChild><Button variant="secondary">See the result</Button></Dialog.Close>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ResultReady({ match }: { match: Match }) {
  const { api } = useGame();
  const router = useRouter();
  const [share, setShare] = useState(false);
  const [naming, setNaming] = useState(false);
  const [named, setNamed] = useState(false);
  const [failed, setFailed] = useState(false);
  const log = match.log!;
  const names = useMemo(() => shortNames(match.players), [match.players]);
  const nameOf = useCallback((id: string) => names.get(id) ?? id, [names]);
  const won = log.result!.winner === "challenger";
  const waiting = match.kind === "title" && won && match.outcome === null;
  const w = words(match);
  const star = match.players.find((p) => p.id === log.result!.playerOfMatch)!;

  // Settling tells every screen to reload, which brings the confirmed match back here.
  const settle = useCallback(() => {
    api.settle(match.id).then(() => setFailed(false), () => setFailed(true));
  }, [api, match.id]);
  useEffect(() => {
    if (match.outcome === null && !waiting) settle();
  }, [match.outcome, waiting, settle]);

  function replay() {
    try {
      sessionStorage.setItem(playbackKey(match.id), "0");
    } catch {
      // Storage blocked: the match opens at its result.
    }
    router.push(`/match/${match.id}`);
  }

  const actions = !match.mine ? (
    <>
      <ButtonLink href="/">Take the crown yourself</ButtonLink>
      <ButtonLink href="/practice" variant="secondary">Practise first</ButtonLink>
    </>
  ) : match.kind === "practice" ? (
    <>
      <ButtonLink href={withVs("/match/preview", match.opponent)}>Play again</ButtonLink>
      <ButtonLink href={withVs("/build", match.opponent)} variant="secondary">Change your XI</ButtonLink>
      <ButtonLink href="/build" variant="secondary">Challenge for the crown</ButtonLink>
    </>
  ) : match.outcome === "exhibition" ? (
    <ButtonLink href="/build">Challenge the new champion</ButtonLink>
  ) : won ? (
    <>
      {match.outcome === "won" && <ButtonLink href="/defend">Prepare your ground</ButtonLink>}
      <Button variant={match.outcome === "won" ? "secondary" : "primary"} disabled={waiting} onClick={() => setShare(true)}>Share your win</Button>
      <ButtonLink href="/" variant="secondary">View your reign</ButtonLink>
    </>
  ) : (
    <>
      <ButtonLink href="/build">Change 3 players and return</ButtonLink>
      <ButtonLink href="/practice" variant="secondary">Practise first</ButtonLink>
    </>
  );

  return (
    <div className="flex flex-col gap-8 py-8">
      {w.tone === "win" && <CrownMoment match={match} onShare={() => setShare(true)} />}
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-5 lg:justify-center">
          <div className="flex flex-col gap-3">
            <h1 className={`text-6xl font-bold leading-[0.95] sm:text-7xl ${w.tone === "win" ? "text-crown" : ""}`}>{w.title}</h1>
            <p className="max-w-md text-lg">{w.text}</p>
          </div>
          {waiting && match.settlesAt !== null && (
            <div className="flex max-w-md items-center justify-between gap-4 rounded-md border border-rule bg-board px-4 py-3">
              <span className="font-medium">The crown is yours in</span>
              <Countdown endsAt={match.settlesAt} label="Time until your title is confirmed" onEnd={settle} />
            </div>
          )}
          {w.tone === "win" && match.shieldUntil !== null && (
            <div className="flex max-w-md items-center justify-between gap-4 rounded-md border border-rule bg-board px-4 py-3">
              <span className="font-medium">Your title is protected for</span>
              <Countdown endsAt={match.shieldUntil} label="Shield time left" />
            </div>
          )}
          {failed && <p role="alert" className="text-ball-text">The result isn’t confirmed yet. <button type="button" className="underline underline-offset-4" onClick={settle}>Try again</button></p>}
          <div className="flex flex-wrap gap-3">{actions}</div>
          {w.tone === "win" && match.outcome === "won" && (
            <p role="status" className="max-w-md text-muted">
              {named ? "Team name saved. It’s on the Hall of Fame now." : "Give your XI a name for the Hall of Fame."}{" "}
              <button type="button" className="min-h-11 font-semibold text-chalk underline underline-offset-4" onClick={() => setNaming(true)}>{named ? "Change it" : "Name your team"}</button>
            </p>
          )}
          <div className="flex flex-wrap gap-x-5">
            {!(match.mine && won && match.kind === "title" && match.outcome === "won") && <Button variant="quiet" disabled={waiting} onClick={() => setShare(true)}>Share</Button>}
            {match.mine && <Button variant="quiet" onClick={replay}>Watch again</Button>}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Scoreboard sides={sides(match)} status={resultText(match)} />
          <p className="text-muted">{tossText(match)}.</p>
          <Performers match={match} nameOf={nameOf} star={star.name} />
        </div>
      </div>
      {match.mine && <Summary match={match} nameOf={nameOf} />}
      {match.mine && match.mode === "tactical" && <YourCalls innings={log.innings} nameOf={nameOf} />}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Worm innings={log.innings} names={{ champion: match.champion.name, challenger: match.challenger.name }} />
        <MatchTabs match={match} innings={log.innings} nameOf={nameOf} live={false} />
      </div>
      <ShareSheet match={match} open={share} onOpenChange={setShare} />
      {w.tone === "win" && match.outcome === "won" && (
        <TeamNameSheet
          name={match.challenger.name} current={null}
          open={naming} onOpenChange={setNaming} onDone={() => setNamed(true)}
        />
      )}
    </div>
  );
}

function Performers({ match, nameOf, star }: { match: Match; nameOf: (id: string) => string; star: string }) {
  const main = match.log!.innings.filter((i) => !i.superOver);
  const did = heroLine(match.log!.innings, (i) => match[i.batting].order, match.log!.result!.playerOfMatch);
  return (
    <section aria-label="Best players" className="rounded-md bg-board p-4">
      <p className="text-muted">Player of the match</p>
      <p className="font-display text-3xl font-semibold">
        {star} <span className="text-xl text-muted">{did}</span>
      </p>
      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {main.map((i) => {
          const against = main.find((x) => x.batting !== i.batting)!;
          const { batters } = performers(i, match[i.batting].order);
          const { bowlers } = performers(against, match[against.batting].order);
          return (
            <ul key={i.batting} className={`border-l-4 pl-3 ${i.batting === "champion" ? "border-crown" : "border-ball"}`}>
              <li className="text-sm text-muted">{match[i.batting].name}</li>
              {batters.map((b) => <li key={b.id} className="flex justify-between gap-2 py-0.5"><span className="truncate">{nameOf(b.id)}</span><span className="shrink-0"><strong className="font-semibold">{b.runs}</strong> <span className="text-muted">({b.balls})</span></span></li>)}
              {bowlers.slice(0, 1).map((b) => <li key={b.id} className="flex justify-between gap-2 py-0.5"><span className="truncate">{nameOf(b.id)}</span><span className="shrink-0"><strong className="font-semibold">{figures(b)}</strong> <span className="text-muted">({bowlOvers(b)})</span></span></li>)}
            </ul>
          );
        })}
      </div>
    </section>
  );
}
