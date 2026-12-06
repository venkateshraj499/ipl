"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { GroundLine, GroundPicker } from "@/components/game/Ground";
import { XIList } from "@/components/game/XIList";
import { readyXI } from "@/components/setup/Setup";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice } from "@/components/ui/States";
import { GameError } from "@/lib/api/GameApi";
import { useBuild, useGame } from "@/lib/api/GameProvider";
import { groundFit, type GroundFit } from "@/lib/match/fit";
import { groundOf, type GroundId } from "@/lib/match/grounds";
import { withVs } from "@/lib/routes";
import { autoLineup, reconcile } from "@/lib/rules/lineup";
import { changesMade, contextOf } from "@/lib/rules/team";
import { TITLE_RULES } from "@/lib/rules/title";
import { type BuildState, type Champion, DEFEND } from "@/lib/types";
import { SetupClock } from "./SetupClock";

/** A new champion picks the ground they defend on, then the XI they defend with, before anyone can challenge. */
export function Defend() {
  const { home, reload: reloadHome } = useGame();
  const { state, reload } = useBuild(DEFEND);
  if (home.status === "error") return <LoadError title="Your defence didn’t load" onRetry={reloadHome} />;
  if (home.status === "loading" || state.status === "loading") return <LoadingRows label="Loading your defence" rows={5} />;
  const c = home.data.champion;
  if (!home.data.viewerIsChampion || !c.setupStage || (state.status === "error" && state.error instanceof GameError)) {
    return (
      <Notice title={home.data.viewerIsChampion ? "Your ground is locked in" : "Only the champion prepares a ground"} action={<ButtonLink href="/">Back to Home</ButtonLink>}>
        {home.data.viewerIsChampion && c.ground ? `You defend at the ${groundOf(c.ground).name}. It stays for your whole reign.` : "Win the crown and you’ll choose where to defend it."}
      </Notice>
    );
  }
  if (state.status === "error") return <LoadError title="Your defence didn’t load" onRetry={reload} />;
  return c.setupStage === "ground" ? <PickGround champion={c} /> : <PickXI champion={c} build={state.data} />;
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="max-w-prose text-muted">{text}</p>
      </div>
      <SetupClock />
    </div>
  );
}

const players = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;

/** Step 1: the ground. Picking it is final, and starts the time to change the XI. */
function PickGround({ champion }: { champion: Champion }) {
  const { api } = useGame();
  const banned = champion.wonOn;
  const [ground, setGround] = useState<GroundId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // How the winning XI does on each ground. Playing it everywhere takes a moment, so the page shows first.
  const xi = champion.xi;
  const [fit, setFit] = useState<GroundFit | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setFit(groundFit(xi, autoLineup(xi))), 30);
    return () => clearTimeout(t);
  }, [xi]);

  async function play() {
    if (!ground) return;
    setBusy(true);
    setError(null);
    try {
      await api.pickGround(ground);
    } catch (e) {
      setError(e instanceof GameError ? e.message : "Your ground wasn’t saved. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-10 pt-6">
      <Heading
        title="Pick your ground"
        text={`Choose where you defend the crown. It stays for your whole reign. If time runs out, one is picked for you at random and you keep the XI you won with.`}
      />
      <div className="flex max-w-2xl flex-col gap-4">
        <GroundPicker
          legend="Your ground"
          value={ground}
          onChange={(g) => { setGround(g); setError(null); }}
          fit={fit}
          banned={banned ? { id: banned, reason: `You won the crown here. Defend somewhere new.` } : null}
        />
        {error && <p role="alert" className="rounded-md border border-ball-text p-3">{error}</p>}
        <Button full onClick={play} disabled={busy || !ground}>{busy ? "Saving…" : ground ? `Play at the ${groundOf(ground).name}` : "Pick a ground"}</Button>
        <p className="text-sm text-muted">Next, you get {TITLE_RULES.squadMinutes} minutes to change up to {players(TITLE_RULES.squadChanges)} in your XI.</p>
      </div>
    </div>
  );
}

const sameXI = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

/** Step 2: the XI. Keep the winning one, or change a few players. Locking in opens challenges. */
function PickXI({ champion, build }: { champion: Champion; build: BuildState }) {
  const { api } = useGame();
  const router = useRouter();
  const winning = champion.xi;
  const built = useMemo(() => readyXI(build), [build]);
  const changed = !sameXI(build.draft, winning.map((p) => p.id));
  const usable = changed && built.issues.length === 0;
  const made = changesMade(build.draft, contextOf(build));
  const [choice, setChoice] = useState<"keep" | "new">(usable ? "new" : "keep");
  const useNew = choice === "new" && usable;
  const team = useNew ? built.xi : winning;
  const lineup = useMemo(() => (useNew ? reconcile(built.xi, build.lineup) : autoLineup(winning)), [useNew, built.xi, build.lineup, winning]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ground = champion.ground ? groundOf(champion.ground) : null;

  async function lock() {
    setBusy(true);
    setError(null);
    try {
      await api.lockDefence(useNew ? build.draft : null, useNew ? lineup : null);
      router.push("/");
    } catch (e) {
      setError(e instanceof GameError ? e.message : "Your XI wasn’t locked in. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-10 pt-6">
      <Heading
        title="Choose your XI"
        text={`Keep the XI you won with, or change up to ${players(TITLE_RULES.squadChanges)}. Challenges open as soon as you lock in. If time runs out, you keep the XI you won with.`}
      />
      <section aria-labelledby="xi-heading" className="flex max-w-2xl flex-col gap-4">
        {ground && <GroundLine id={ground.id} className="font-medium" />}
        <h2 id="xi-heading" className="sr-only">Your XI</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Which XI defends</legend>
          {[
            { id: "keep" as const, name: "The XI you won with", text: "One tap. Your batting order and bowling plan stay as they were." },
            ...(usable ? [{ id: "new" as const, name: "Your new XI", text: `${players(made)} changed, set up the way you left it.` }] : []),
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
        <ButtonLink href={withVs("/build", DEFEND)} variant="secondary" full>{changed ? "Change your new XI" : `Change up to ${players(TITLE_RULES.squadChanges)}`}</ButtonLink>
        <details className="group rounded-md bg-board px-4">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="font-medium">{useNew ? "Your new XI" : "The XI you won with"}</span>
            <span className="font-semibold underline underline-offset-4 group-open:hidden">See XI</span>
            <span className="hidden font-semibold underline underline-offset-4 group-open:inline">Hide XI</span>
          </summary>
          <div className="pb-3"><XIList players={lineup.order.map((id) => team.find((p) => p.id === id)!)} side="champion" compact /></div>
        </details>

        {error && <p role="alert" className="rounded-md border border-ball-text p-3">{error}</p>}
        <Button full onClick={lock} disabled={busy}>{busy ? "Locking in…" : "Lock in your XI"}</Button>
      </section>
    </div>
  );
}
