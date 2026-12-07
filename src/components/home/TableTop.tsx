"use client";

import Link from "next/link";
import { Move, signed, Who } from "@/components/fame/PointsTable";
import { useLeague } from "@/lib/api/GameProvider";
import { table, type Standing } from "@/lib/league";
import { ordinal } from "@/lib/types";

const pts = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

function Row({ r }: { r: Standing }) {
  return (
    <li className={`grid grid-cols-[2rem_2.5rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-3 ${r.you ? "bg-board" : ""}`}>
      <span className="text-right font-display text-xl text-muted">{r.rank}</span>
      <span className="text-sm"><Move move={r.move} /></span>
      <Who r={r} />
      <span className="font-display text-xl font-bold">{signed(r.points)} <span className="font-body text-sm font-normal text-muted">pts</span></span>
    </li>
  );
}

/** The top three this week, and where the viewer stands if they're further down. Nothing until there's a table. */
export function TableTop() {
  const { state } = useLeague();
  if (state.status !== "ready") return null;
  const rows = table(state.data, "week");
  if (rows.length === 0) return null;
  const me = rows.find((r) => r.you);
  const above = me && me.rank > 1 ? rows[me.rank - 2]! : null;
  return (
    <section aria-labelledby="table-top">
      <h2 id="table-top" className="mb-4 text-3xl">This week’s table</h2>
      <ol className="divide-y divide-rule border-y border-rule">
        {rows.slice(0, 3).map((r) => <Row key={r.person} r={r} />)}
        {me && me.rank > 3 && <Row r={me} />}
      </ol>
      <p className="mt-3 text-muted">
        {me && above
          ? above.points === me.points ? `You’re ${ordinal(me.rank)}, level on points with ${above.name}.` : `You’re ${ordinal(me.rank)}, ${pts(above.points - me.points)} behind ${above.name}.`
          : me ? "You’re top of the table." : "Take the crown for 3 points. Each defence adds 1."}{" "}
        <Link href="/hall-of-fame" className="inline-flex min-h-11 items-center font-semibold text-chalk underline underline-offset-4">See the full table</Link>
      </p>
    </section>
  );
}
