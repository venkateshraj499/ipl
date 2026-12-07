"use client";

import Link from "next/link";
import { useLeague } from "@/lib/api/GameProvider";
import { afterMatch, afterMatchLines } from "@/lib/league";

/** What your title match did to your place on this week's table, and your record against that champion. */
export function TableLine({ matchId }: { matchId: string }) {
  const { state } = useLeague();
  if (state.status !== "ready") return null;
  const a = afterMatch(state.data, matchId);
  if (!a) return null;
  const [first, ...rest] = afterMatchLines(a);
  return (
    <div className="flex max-w-md flex-col gap-1 rounded-md border border-rule bg-board px-4 py-3">
      <p className="font-medium">{first}</p>
      {rest.map((l) => <p key={l} className="text-muted">{l}</p>)}
      <Link href="/hall-of-fame" className="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4">See the table</Link>
    </div>
  );
}
