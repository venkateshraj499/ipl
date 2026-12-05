"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { Crown } from "@/components/game/Crown";
import { GroundFacts, GroundPicker, groundLine } from "@/components/game/Ground";
import { ChallengeBlocked } from "@/components/home/ChallengePanel";
import { NotReady, readyXI } from "@/components/setup/Setup";
import { SignInSheet } from "@/components/shell/SignInSheet";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice, OpenMatch } from "@/components/ui/States";
import { GameError } from "@/lib/api/GameApi";
import { useBuild, useGame } from "@/lib/api/GameProvider";
import { possessive, shortNames } from "@/lib/names";
import { withVs } from "@/lib/routes";
import { onPaper } from "@/lib/match/review";
import { autoLineup, keeperOf, oversBowled, reconcile } from "@/lib/rules/lineup";
import { DEFEND, type GroundId, type HomeState, type Lineup, type MatchMode, type Opponent, type Player } from "@/lib/types";

const MODES: { mode: MatchMode; name: string; text: string }[] = [
  { mode: "full", name: "Full simulation", text: "Watch your plan play out. About 3 minutes." },
  { mode: "tactical", name: "Tactical", text: "Make about 8 key calls as you go. About 4 minutes." },
];

export function Preview({ vs }: { vs: string | null }) {
  const { home, reload: reloadHome } = useGame();
  const { state, reload } = useBuild(vs);
  if (state.status === "error" || home.status === "error") return <LoadError title="The match didn’t load" onRetry={() => { reload(); reloadHome(); }} error={state.status === "error" ? state.error : null} />;
  if (state.status === "loading" || home.status === "loading") return <LoadingRows label="Loading the match" rows={5} />;
  if (vs === null && home.data.activeMatch) return <OpenMatch id={home.data.activeMatch} />;
  if (vs === DEFEND) return <Notice title="This XI is for your defence" action={<ButtonLink href="/defend">Back to your ground</ButtonLink>}>Champions don’t play a preview. Lock in your ground and XI instead.</Notice>;
  const { xi, issues } = readyXI(state.data);
  if (issues.length) return <NotReady issues={issues} vs={vs} />;
  return <PreviewReady vs={vs} home={home.data} opponent={state.data.opponent} ground={state.data.ground} xi={xi} lineup={reconcile(xi, state.data.lineup)} />;
}

function Attack({ overs, names, side, label }: { overs: string[]; names: Map<string, string>; side: "champion" | "challenger"; label: string }) {
  const ids = [...new Set(overs)].sort((a, b) => oversBowled(overs, b) - oversBowled(overs, a));
  return (
    <div className={`border-l-4 pl-3 ${side === "champion" ? "border-crown" : "border-ball"}`}>
      <h3 className="text-xl">{label}</h3>
      <p className="text-muted">
        {ids.map((id, i) => <span key={id}>{i > 0 && ", "}<span className="text-chalk">{names.get(id)}</span> {oversBowled(overs, id)}</span>)}
      </p>
    </div>
  );
}

/** Each part of both XIs side by side, so a gap shows before the match. */
function OnPaper({ theirs, mine, squad, them }: { theirs: Lineup; mine: Lineup; squad: Map<string, Player>; them: string }) {
  const a = onPaper(theirs, squad), b = onPaper(mine, squad);
  return (
    <div className="rounded-md bg-board px-3 pb-2">
      <table className="w-full text-sm">
        <caption className="py-2 text-left font-display text-xl font-semibold text-chalk">On paper</caption>
        <thead>
          <tr className="text-muted"><th scope="col" className="py-1 text-left font-normal">Average rating</th><th scope="col" className="w-16 py-1 text-right font-normal">{them}</th><th scope="col" className="w-16 py-1 text-right font-normal">You</th></tr>
        </thead>
        <tbody>
          {a.map((x, i) => {
            const y = b[i]!.rating;
            return (
              <tr key={x.id} className="border-t border-rule">
                <th scope="row" className="py-1.5 text-left font-medium">{x.name}</th>
                <td className={`py-1.5 text-right ${x.rating > y ? "font-semibold text-chalk" : "text-muted"}`}>{x.rating}</td>
                <td className={`py-1.5 text-right ${y > x.rating ? "font-semibold text-chalk" : "text-muted"}`}>{y}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="pt-1 text-xs text-muted">The higher number is in bold. Ratings shape a match but don’t decide it.</p>
    </div>
  );
}

type Ready = { vs: string | null; home: HomeState; opponent: Opponent; ground: GroundId | null; xi: Player[]; lineup: Lineup };

function PreviewReady({ vs, home, opponent, ground: start, xi, lineup }: Ready) {
  const { api, refresh } = useGame();
  const router = useRouter();
  const [mode, setMode] = useState<MatchMode>("full");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signIn, setSignIn] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const title = vs === null;
  // Practice can be on any ground. It starts on the one this opponent would really be played on.
  const [ground, setGround] = useState<GroundId | null>(start ?? "belter");
  const me = home.viewer?.name ?? "You";
  const theirs = useMemo(() => opponent.lineup ?? autoLineup(opponent.xi), [opponent]);
  const names = useMemo(() => shortNames([...opponent.xi, ...xi]), [opponent.xi, xi]);
  const nameOf = new Map([...opponent.xi, ...xi].map((p) => [p.id, p.name]));
  const squad = useMemo(() => new Map([...opponent.xi, ...xi].map((p) => [p.id, p])), [opponent.xi, xi]);
  const keepers = [keeperOf(opponent.xi, theirs), keeperOf(xi, lineup)];
  const dagger = (id: string, k: string | null) => id === k && <><span aria-hidden> †</span><span className="sr-only">, wicketkeeper</span></>;
  const blocked = title && (home.viewerIsChampion || home.champion.protectedUntil !== null || home.champion.setupUntil !== null || home.attempts.left === 0);
  const onTimer = useCallback(() => refresh(), [refresh]);

  async function onAd() {
    setAdBusy(true);
    await api.claimAdAttempt().catch(() => setError("That attempt couldn’t be added. Try again."));
    setAdBusy(false);
  }
  async function play() {
    if (title && !home.viewer) return setSignIn(true);
    setBusy(true);
    setError(null);
    try {
      router.push(`/match/${await api.startMatch(vs, mode, title ? null : ground)}`);
    } catch (e) {
      setError(e instanceof GameError ? e.message : `The match didn’t start. ${home.attempts.limited ? "No attempt was used. " : ""}Try again.`);
      refresh();
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8 pb-10 pt-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl sm:text-5xl">{title ? "Playing for the crown" : "Practice match"}</h1>
        <p className="text-muted">
          {title ? `Beat ${opponent.name} and you become No. 1. One match decides it.` : `${opponent.teamName}. Nothing is at stake.`} 20 overs a side.
        </p>
        {title && <p className="font-medium">{groundLine(start)}</p>}
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-label="Both teams" className="flex flex-col gap-6">
          <div className="overflow-hidden rounded-md bg-board">
            <div className="grid grid-cols-2">
              <h2 className="flex items-center gap-2 border-t-4 border-crown px-3 py-3 text-2xl">{title && <Crown className="size-5 shrink-0 text-crown" />}<span className="truncate">{opponent.name}</span></h2>
              <h2 className="truncate border-t-4 border-ball px-3 py-3 text-right text-2xl">{me}</h2>
            </div>
            <ol>
              {theirs.order.map((id, i) => (
                <li key={id} className="grid min-h-10 grid-cols-[1fr_2.25rem_1fr] items-center border-t border-rule px-3 py-1.5">
                  <span className="font-medium leading-tight"><span className="sr-only">{opponent.name}: </span>{nameOf.get(id)}{dagger(id, keepers[0]!)}</span>
                  <span aria-hidden className="text-center font-display text-lg text-muted">{i + 1}</span>
                  <span className="text-right font-medium leading-tight"><span className="sr-only">{me}: </span>{nameOf.get(lineup.order[i]!)}{dagger(lineup.order[i]!, keepers[1]!)}</span>
                </li>
              ))}
            </ol>
            <p className="border-t border-rule px-3 py-2 text-sm text-muted">† Wicketkeeper</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Attack overs={theirs.overs} names={names} side="champion" label={`${possessive(opponent.name)} bowling`} />
            <Attack overs={lineup.overs} names={names} side="challenger" label="Your bowling" />
          </div>
          <OnPaper theirs={theirs} mine={lineup} squad={squad} them={opponent.name} />
        </section>

        <section aria-label="Start the match" className="flex flex-col gap-4">
          {title ? (
            start && (
              <div className="flex flex-col gap-2 rounded-md bg-board p-4">
                <h2 className="text-2xl">{`${possessive(opponent.name)} ground`}</h2>
                <GroundFacts id={start} />
              </div>
            )
          ) : (
            <GroundPicker legend="Where do you want to play?" value={ground} onChange={setGround} />
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 font-display text-2xl font-semibold">How do you want to play?</legend>
            {MODES.map((m) => (
              <label key={m.mode} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-md border px-4 py-3 ${mode === m.mode ? "border-chalk bg-board" : "border-control hover:bg-board"} has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk`}>
                <input type="radio" name="mode" value={m.mode} checked={mode === m.mode} onChange={() => setMode(m.mode)} className="size-5 shrink-0 accent-chalk" />
                <span>
                  <span className="block font-semibold">{m.name}</span>
                  <span className="block text-sm text-muted">{m.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="rounded-md border border-ball-text p-3">{error}</p>}
          {blocked ? (
            <ChallengeBlocked data={home} onShieldEnd={onTimer} onSetupEnd={onTimer} onAttemptReady={onTimer} onAd={onAd} adBusy={adBusy} />
          ) : (
            <Button full onClick={play} disabled={busy}>{busy ? "Starting…" : title ? "Play for the crown" : "Play practice match"}</Button>
          )}
          {title && !blocked && (!home.viewer || home.attempts.limited) && <p className="text-sm text-muted">{home.viewer ? `Uses 1 of your ${home.attempts.left} ${home.attempts.left === 1 ? "attempt" : "attempts"}.` : "You’ll sign in first."}</p>}
          <ButtonLink href={withVs("/setup", vs)} variant="secondary" full>Back to setup</ButtonLink>
        </section>
      </div>
      <SignInSheet open={signIn} onOpenChange={setSignIn} />
    </div>
  );
}
