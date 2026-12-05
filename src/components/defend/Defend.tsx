"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { GroundPicker } from "@/components/game/Ground";
import { XIList } from "@/components/game/XIList";
import { readyXI } from "@/components/setup/Setup";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice } from "@/components/ui/States";
import { Countdown } from "@/components/ui/Timer";
import { GameError } from "@/lib/api/GameApi";
import { useBuild, useGame } from "@/lib/api/GameProvider";
import { groundFit, type GroundFit } from "@/lib/match/fit";
import { groundOf, GROUND_IDS, type GroundId } from "@/lib/match/grounds";
import { withVs } from "@/lib/routes";
import { autoLineup, reconcile } from "@/lib/rules/lineup";
import { type BuildState, type Champion, DEFEND } from "@/lib/types";

/** A new champion picks the ground they defend on and the XI they defend with, before anyone can challenge. */
export function Defend() {
  const { home, reload: reloadHome } = useGame();
  const { state, reload } = useBuild(DEFEND);
  if (home.status === "error") return <LoadError title="Your defence didn’t load" onRetry={reloadHome} />;
  if (home.status === "loading" || state.status === "loading") return <LoadingRows label="Loading your defence" rows={5} />;
  const c = home.data.champion;
  if (!home.data.viewerIsChampion || !c.setupUntil || (state.status === "error" && state.error instanceof GameError)) {
    return (
      <Notice title={home.data.viewerIsChampion ? "Your ground is locked in" : "Only the champion prepares a ground"} action={<ButtonLink href="/">Back to Home</ButtonLink>}>
        {home.data.viewerIsChampion && c.ground ? `You defend at the ${groundOf(c.ground).name}. It stays for your whole reign.` : "Win the crown and you’ll choose where to defend it."}
      </Notice>
    );
  }
  if (state.status === "error") return <LoadError title="Your defence didn’t load" onRetry={reload} />;
  return <DefendReady champion={c} setupUntil={c.setupUntil} build={state.data} />;
}

const sameXI = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

function DefendReady({ champion, setupUntil, build }: { champion: Champion; setupUntil: number; build: BuildState }) {
  const { api, refresh } = useGame();
  const router = useRouter();
  const banned = champion.wonOn;
  const [ground, setGround] = useState<GroundId>(build.ground && build.ground !== banned ? build.ground : GROUND_IDS.find((g) => g !== banned)!);
  const winning = champion.xi;
  const built = useMemo(() => readyXI(build), [build]);
  const changed = !sameXI(build.draft, winning.map((p) => p.id));
  const usable = changed && built.issues.length === 0;
  const [choice, setChoice] = useState<"keep" | "new">(usable ? "new" : "keep");
  const team = choice === "new" && usable ? built.xi : winning;
  const lineup = useMemo(() => (choice === "new" && usable ? reconcile(built.xi, build.lineup) : autoLineup(winning)), [choice, usable, built.xi, build.lineup, winning]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Playing the XI on every ground takes a moment, so the page shows first.
  const key = team.map((p) => p.id).join();
  const [fits, setFits] = useState<{ key: string; fit: GroundFit } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setFits({ key, fit: groundFit(team, lineup) }), 30);
    return () => clearTimeout(t);
  }, [key, team, lineup]);
  const fit = fits?.key === key ? fits.fit : null;

  function pick(g: GroundId) {
    setGround(g);
    setError(null);
    // Kept straight away, so the choice stands even if time runs out.
    api.setDefence({ ground: g, xi: null, lineup: null, lock: false }).catch((e: unknown) => setError(e instanceof GameError ? e.message : "Your ground wasn’t saved. Try again."));
  }
  async function lock() {
    setBusy(true);
    setError(null);
    try {
      await api.setDefence({ ground, xi: choice === "new" && usable ? build.draft : null, lineup: choice === "new" && usable ? lineup : null, lock: true });
      router.push("/");
    } catch (e) {
      setError(e instanceof GameError ? e.message : "Your defence wasn’t locked in. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-10 pt-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl sm:text-5xl">Prepare your ground</h1>
        <p className="max-w-prose text-muted">Choose where you defend the crown and the XI you defend it with. Both stay for your whole reign. Nobody can challenge until you lock them in.</p>
      </div>
      <div className="flex max-w-md items-center justify-between gap-4 rounded-md border border-rule bg-board px-4 py-3">
        <span className="font-medium">Lock in within</span>
        <Countdown endsAt={setupUntil} label="Setup time left" onEnd={refresh} />
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <GroundPicker
          legend="1. Your ground"
          value={ground}
          onChange={pick}
          fit={fit}
          banned={banned ? { id: banned, reason: `You won the crown here. Defend somewhere new.` } : null}
        />

        <section aria-labelledby="xi-heading" className="flex flex-col gap-4">
          <h2 id="xi-heading" className="text-2xl">2. Your XI</h2>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Which XI defends</legend>
            {[
              { id: "keep" as const, name: "The XI you won with", text: "One tap. Your batting order and bowling plan stay as they were." },
              ...(usable ? [{ id: "new" as const, name: "Your new XI", text: "The team you just built and set up." }] : []),
            ].map((o) => (
              <label key={o.id} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-md border px-4 py-3 ${choice === o.id ? "border-chalk bg-board" : "border-control hover:bg-board"} has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-chalk`}>
                <input type="radio" name="xi" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="size-5 shrink-0 accent-chalk" />
                <span>
                  <span className="block font-semibold">{o.name}</span>
                  <span className="block text-sm text-muted">{o.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {changed && !usable && <p className="text-sm text-muted">Your new XI isn’t ready yet: {built.issues[0]}</p>}
          <ButtonLink href={withVs("/build", DEFEND)} variant="secondary" full>{changed ? "Change your new XI" : "Build a new XI"}</ButtonLink>
          <details className="group rounded-md bg-board px-4">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
              <span className="font-medium">{choice === "new" && usable ? "Your new XI" : "The XI you won with"}</span>
              <span className="font-semibold underline underline-offset-4 group-open:hidden">See XI</span>
              <span className="hidden font-semibold underline underline-offset-4 group-open:inline">Hide XI</span>
            </summary>
            <div className="pb-3"><XIList players={lineup.order.map((id) => team.find((p) => p.id === id)!)} side="champion" compact /></div>
          </details>

          {error && <p role="alert" className="rounded-md border border-ball-text p-3">{error}</p>}
          <Button full onClick={lock} disabled={busy}>{busy ? "Locking in…" : `Lock in the ${groundOf(ground).name}`}</Button>
          <p className="text-sm text-muted">Challenges open as soon as you lock in. If time runs out first, you defend at the {groundOf(ground).name} with the XI you won with.</p>
        </section>
      </div>
    </div>
  );
}
