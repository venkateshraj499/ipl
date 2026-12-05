"use client";

import { useCallback } from "react";
import { XIList } from "@/components/game/XIList";
import { ButtonLink } from "@/components/ui/Button";
import { LoadError, LoadingRows } from "@/components/ui/States";
import type { GameApi } from "@/lib/api/GameApi";
import { useLoad } from "@/lib/api/GameProvider";
import { withVs } from "@/lib/routes";
import { formatPrice, type PracticeTeam } from "@/lib/types";

const LEVEL = { Easy: 1, Medium: 2, Hard: 3 } as const;

function Level({ level }: { level: PracticeTeam["level"] }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span aria-hidden className="flex items-end gap-0.5">
        {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 ${n === 1 ? "h-2" : n === 2 ? "h-3" : "h-4"} ${n <= LEVEL[level] ? "bg-chalk" : "border border-control"}`} />)}
      </span>
      {level}
    </span>
  );
}

export function Practice() {
  const fetch = useCallback((api: GameApi) => api.getPracticeTeams(), []);
  const { state, reload } = useLoad(fetch);
  if (state.status === "error") return <LoadError title="Practice teams didn’t load" onRetry={reload} />;
  if (state.status === "loading") return <LoadingRows label="Loading practice teams" />;
  return (
    <div className="flex flex-col gap-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-5xl sm:text-6xl">Practice</h1>
        <p className="max-w-prose text-lg">Play as often as you like. It’s free, needs no sign-in, and the crown isn’t at stake.</p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {state.data.map((t, i) => (
          <li key={t.id} className="flex min-w-0 flex-col gap-3 rounded-md bg-board p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-3xl">{t.teamName}</h2>
                {t.defences === null ? i === 0 && t.level === "Easy" && <p className="text-muted">A gentle first match</p> : <p className="text-muted">Past champion, {t.defences} title {t.defences === 1 ? "defence" : "defences"}</p>}
              </div>
              <Level level={t.level} />
            </div>
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-rule">
                <span className="min-w-0 truncate text-muted">{t.xi.slice(0, 4).map((p) => p.name).join(", ")}</span>
                <span className="shrink-0 font-semibold underline underline-offset-4 group-open:hidden">See XI</span>
                <span className="hidden shrink-0 font-semibold underline underline-offset-4 group-open:inline">Hide XI</span>
              </summary>
              <XIList players={t.xi} side="champion" compact />
              <p className="pt-2 text-sm text-muted">{formatPrice(t.xi.reduce((s, p) => s + p.priceCr, 0))} spent</p>
            </details>
            <ButtonLink href={withVs("/build", t.id)} variant="secondary" full className="mt-auto">Practise against this XI<span className="sr-only">, {t.teamName}</span></ButtonLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
