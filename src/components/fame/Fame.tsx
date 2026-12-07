"use client";

import { GroundChip } from "@/components/game/Ground";
import Link from "next/link";
import { Tabs } from "radix-ui";
import { useCallback, useState, type ReactNode } from "react";
import { PlayerDetails } from "@/components/build/PlayerDetails";
import { Crown } from "@/components/game/Crown";
import { ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows, Notice } from "@/components/ui/States";
import type { GameApi } from "@/lib/api/GameApi";
import { useLoad } from "@/lib/api/GameProvider";
import { withVs } from "@/lib/routes";
import { formatDay, formatHeld, formatPrice, ordinal, type Player, type Reign } from "@/lib/types";
import { PointsTable } from "./PointsTable";

const useReigns = () => useLoad(useCallback((api: GameApi) => api.getReigns(), []));

const Defences = ({ n, big }: { n: number; big?: boolean }) => (
  <p className="flex shrink-0 flex-col items-center">
    <span className={`min-w-14 rounded-sm bg-ground px-3 text-center font-display font-bold leading-[1.1] text-crown ${big ? "text-7xl" : "text-4xl"}`}>{n}</span>
    <span className="mt-1 text-sm text-muted">{n === 1 ? "defence" : "defences"}</span>
  </p>
);

const tab = "min-h-12 flex-1 border-b-2 border-transparent font-display text-xl font-semibold text-muted data-[state=active]:border-chalk data-[state=active]:text-chalk";

export function HallOfFame() {
  return (
    <div className="flex flex-col gap-8 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-5xl sm:text-6xl">Hall of Fame</h1>
        <p className="max-w-prose text-lg">Who’s top of the table, and every team that has held the crown.</p>
      </div>
      <Tabs.Root defaultValue="table">
        <Tabs.List aria-label="Hall of Fame" className="flex border-b border-rule sm:max-w-sm">
          <Tabs.Trigger value="table" className={tab}>Table</Tabs.Trigger>
          <Tabs.Trigger value="reigns" className={tab}>Reigns</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="table" className="pt-6"><PointsTable /></Tabs.Content>
        <Tabs.Content value="reigns" className="pt-6"><Reigns /></Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function Record({ id, title, r, value, children }: { id: string; title: string; r: Reign; value: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-wrap items-center justify-between gap-4 rounded-md border-4 border-board-raised bg-board p-5">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="text-xl font-medium text-crown">{title}</h2>
        <p className="font-display text-4xl font-semibold">{r.teamName}</p>
        <p className="text-muted">{r.name}, {value}</p>
        <Link href={`/hall-of-fame/${r.id}`} className="flex min-h-11 items-center self-start font-semibold underline underline-offset-4">See the team<span className="sr-only">: {r.teamName}</span></Link>
      </div>
      {children}
    </section>
  );
}

function Reigns() {
  const { state, reload } = useReigns();
  if (state.status === "error") return <LoadError title="The reigns didn’t load" onRetry={reload} />;
  if (state.status === "loading") return <LoadingRows label="Loading the reigns" />;
  const { now, reigns } = state.data;
  const held = (r: Reign) => (r.to ?? now) - r.from;
  const most = [...reigns].sort((a, b) => b.defences - a.defences || held(b) - held(a))[0]!;
  const longest = [...reigns].sort((a, b) => held(b) - held(a))[0]!;
  return (
    <div className="flex flex-col gap-8">
      {reigns.length > 1 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Record id="most" title="Most defences in a reign" r={most} value={`${formatHeld(held(most))} at No. 1`}><Defences n={most.defences} big /></Record>
          <Record id="longest" title="Longest reign" r={longest} value={`${longest.defences} ${longest.defences === 1 ? "defence" : "defences"}`}>
            <p className="flex shrink-0 flex-col items-center">
              <span className="rounded-sm bg-ground px-3 text-center font-display text-5xl font-bold leading-[1.1] text-crown">{formatHeld(held(longest))}</span>
              <span className="mt-1 text-sm text-muted">{longest.to === null ? "and counting" : "at No. 1"}</span>
            </p>
          </Record>
        </div>
      )}

      <section aria-labelledby="reigns">
        <h2 id="reigns" className="pb-2 text-3xl">Every reign</h2>
        <ol className="border-y border-rule">
          {reigns.map((r) => (
            <li key={r.id} className="border-b border-rule last:border-b-0">
              <Link href={`/hall-of-fame/${r.id}`} className="grid grid-cols-[1fr_auto] items-center gap-4 px-2 py-4 hover:bg-board sm:grid-cols-[9rem_1fr_auto]">
                <span className="hidden text-muted sm:block">{r.to === null ? "Now" : formatDay(r.to)}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-display text-2xl font-semibold">{r.to === null && <Crown className="size-5 shrink-0 text-crown" />}<span>{r.teamName}</span></span>
                  <span className="block text-muted">
                    {r.name}{r.reignNo > 1 && `, ${ordinal(r.reignNo)} reign`}. {r.tookFrom ? `Took the crown from ${r.tookFrom}` : "The first champion"}{r.lostTo ? `, lost it to ${r.lostTo}` : ", still holds it"}.
                  </span>
                  {r.ground && <span className="mt-1 block"><GroundChip id={r.ground} /></span>}
                </span>
                <Defences n={r.defences} />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function ReignDetail({ id }: { id: string }) {
  const { state, reload } = useReigns();
  const [open, setOpen] = useState<Player | null>(null);
  if (state.status === "error") return <LoadError title="This team didn’t load" onRetry={reload} />;
  if (state.status === "loading") return <LoadingRows label="Loading this team" />;
  const { now, reigns } = state.data;
  const r: Reign | undefined = reigns.find((x) => x.id === id);
  if (!r) return <Notice title="No such reign" action={<ButtonLink href="/hall-of-fame" variant="secondary">Back to Hall of Fame</ButtonLink>}>That team isn’t in the Hall of Fame.</Notice>;
  const facts: [string, string][] = [
    ["Held the crown", formatHeld((r.to ?? now) - r.from)],
    ["From", formatDay(r.from)],
    ["Until", r.to === null ? "Still champion" : formatDay(r.to)],
    ["Took it from", r.tookFrom ?? "The first champion"],
    ["Lost it to", r.lostTo ?? "No one yet"],
    ["Spent", formatPrice(r.xi.reduce((s, p) => s + p.priceCr, 0))],
  ];
  return (
    <div className="flex flex-col gap-6 py-8">
      <Link href="/hall-of-fame" className="flex min-h-11 items-center self-start font-semibold underline underline-offset-4">Hall of Fame</Link>
      <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-12">
        <div className="flex flex-col gap-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              {r.to === null && <p className="flex items-center gap-2 font-medium text-crown"><Crown className="size-5 text-crown" />Champion</p>}
              <h1 className="text-5xl">{r.teamName}</h1>
              <p className="mt-1 text-lg text-muted">{r.name}{r.reignNo > 1 && `, ${ordinal(r.reignNo)} reign`}</p>
              {r.ground && <p className="mt-2"><GroundChip id={r.ground} /></p>}
            </div>
            <Defences n={r.defences} />
          </div>
          <dl>
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-rule py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {r.to === null ? <ButtonLink href="/" full>Challenge for the crown</ButtonLink> : <ButtonLink href={withVs("/build", r.id)} full>Practise against this XI</ButtonLink>}
        </div>
        <section aria-labelledby="xi">
          <h2 id="xi" className="pb-2 text-3xl">The XI</h2>
          <ol className="border-l-4 border-crown">
            {r.xi.map((p, i) => (
              <li key={p.id} className="border-b border-rule last:border-b-0">
                <button type="button" onClick={() => setOpen(p)} className="flex min-h-12 w-full items-center gap-3 px-3 text-left hover:bg-board">
                  <span aria-hidden className="w-6 text-right font-display text-xl text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 font-medium">{p.name}<span className="sr-only">, details</span></span>
                  {p.overseas && <span className="text-sm text-muted">overseas</span>}
                  <span className="w-12 text-right text-sm text-muted">{p.role}</span>
                  <span className="w-12 text-right font-display text-xl font-semibold">{p.priceCr.toFixed(1)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <PlayerDetails player={open} onClose={() => setOpen(null)} />
    </div>
  );
}
