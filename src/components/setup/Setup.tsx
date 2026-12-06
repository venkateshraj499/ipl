"use client";

import { Tabs } from "radix-ui";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice, OpenMatch } from "@/components/ui/States";
import { Toast } from "@/components/ui/Toast";
import { useBuild, useGame } from "@/lib/api/GameProvider";
import { shortNames } from "@/lib/names";
import { withVs } from "@/lib/routes";
import { autoOrder, autoOvers, keeperOf, reconcile } from "@/lib/rules/lineup";
import { contextOf, teamIssues } from "@/lib/rules/team";
import { type BuildState, DEFEND, type Lineup, type Player } from "@/lib/types";
import { BattingTab } from "./BattingTab";
import { BowlingTab } from "./BowlingTab";
import { SetupClock } from "@/components/defend/SetupClock";

const tab = "min-h-12 flex-1 border-b-2 border-transparent font-display text-xl font-semibold text-muted data-[state=active]:border-chalk data-[state=active]:text-chalk";

/** The saved XI in play order, or the reasons it isn't ready. */
export function readyXI(build: BuildState): { xi: Player[]; issues: string[] } {
  const byId = new Map(build.players.map((p) => [p.id, p]));
  const xi = build.draft.flatMap((id) => byId.get(id) ?? []);
  return { xi, issues: teamIssues(xi, contextOf(build)) };
}

export function NotReady({ issues, vs }: { issues: string[]; vs: string | null }) {
  return (
    <Notice title="Your XI isn’t ready" action={<ButtonLink href={withVs("/build", vs)}>Go to team builder</ButtonLink>}>
      <ul className="list-disc pl-5 text-chalk">{issues.map((i) => <li key={i}>{i}</li>)}</ul>
    </Notice>
  );
}

export function Setup({ vs }: { vs: string | null }) {
  const { home, reload: reloadHome } = useGame();
  const { state, reload } = useBuild(vs);
  if (state.status === "error" || home.status === "error") return <LoadError title="Your XI didn’t load" onRetry={() => { reload(); reloadHome(); }} error={state.status === "error" ? state.error : null} />;
  if (state.status === "loading" || home.status === "loading") return <LoadingRows label="Loading your XI" rows={7} />;
  if (vs === null && home.data.activeMatch) return <OpenMatch id={home.data.activeMatch} />;
  const { xi, issues } = readyXI(state.data);
  if (issues.length) return <NotReady issues={issues} vs={vs} />;
  return <SetupReady xi={xi} saved={state.data.lineup} vs={vs} />;
}

function SetupReady({ xi, saved, vs }: { xi: Player[]; saved: Lineup | null; vs: string | null }) {
  const { api } = useGame();
  const router = useRouter();
  const [lineup, setLineup] = useState(() => reconcile(xi, saved));
  const [view, setView] = useState("batting");
  const [toast, setToast] = useState<{ open: boolean; message: string; undo: Lineup | null }>({ open: false, message: "", undo: null });
  const [saveFailed, setSaveFailed] = useState(false);
  const names = useMemo(() => shortNames(xi), [xi]);
  const byId = useMemo(() => new Map(xi.map((p) => [p.id, p])), [xi]);
  const next = vs === DEFEND ? "Continue to lock in" : "Continue to preview";

  function save(next: Lineup) {
    setLineup(next);
    api.saveLineup(next, vs).then(() => setSaveFailed(false), () => setSaveFailed(true));
  }
  function auto() {
    const before = lineup;
    save(view === "batting" ? { ...lineup, order: autoOrder(xi) } : { ...lineup, overs: autoOvers(xi) });
    setToast({ open: true, message: view === "batting" ? "Batting order arranged" : "Bowling plan arranged", undo: before });
  }
  async function proceed() {
    await api.saveLineup(lineup, vs).catch(() => setSaveFailed(true));
    router.push(vs === DEFEND ? "/defend" : withVs("/match/preview", vs));
  }

  return (
    <div className="pb-28 lg:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 pt-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl sm:text-5xl">Set up your XI</h1>
          <p className="text-muted">It’s ready to play as it is. Change the batting order or who bowls each over.</p>
        </div>
        <div className="hidden gap-3 lg:flex">
          <ButtonLink href={withVs("/build", vs)} variant="secondary">Back to your XI</ButtonLink>
          <Button onClick={proceed}>{next}</Button>
        </div>
      </div>
      {vs === DEFEND && <SetupClock className="mb-4" />}
      {saveFailed && <p role="status" className="mb-4 text-ball-text">Your setup isn’t being saved on this device.</p>}

      <Tabs.Root value={view} onValueChange={setView}>
        <div className="flex items-center gap-4 border-b border-rule">
          <Tabs.List aria-label="Setup" className="-mb-px flex flex-1 sm:max-w-sm">
            <Tabs.Trigger value="batting" className={tab}>Batting</Tabs.Trigger>
            <Tabs.Trigger value="bowling" className={tab}>Bowling</Tabs.Trigger>
          </Tabs.List>
          <Button variant="quiet" className="ml-auto" onClick={auto}>Auto-arrange</Button>
        </div>
        <Tabs.Content value="batting" className="pt-4">
          <BattingTab order={lineup.order} byId={byId} onChange={(order) => save({ ...lineup, order })} keeper={keeperOf(xi, lineup)} onKeeper={(keeper) => save({ ...lineup, keeper })} />
        </Tabs.Content>
        <Tabs.Content value="bowling" className="pt-4">
          <BowlingTab overs={lineup.overs} xi={xi} names={names} onChange={(overs) => save({ ...lineup, overs })} />
        </Tabs.Content>
      </Tabs.Root>

      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-rule bg-board px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <ButtonLink href={withVs("/build", vs)} variant="secondary" compact className="flex-1">Back</ButtonLink>
        <Button className="flex-[2]" onClick={proceed}>{next}</Button>
      </div>
      <Toast open={toast.open} onOpenChange={(open) => setToast({ ...toast, open })} message={toast.message} action={toast.undo ? { label: "Undo", onClick: () => save(toast.undo!) } : undefined} />
    </div>
  );
}
