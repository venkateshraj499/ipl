import { BallStrip } from "@/components/game/BallStrip";
import { bowlOvers, figures, scorecard } from "@/lib/match/summary";
import type { InningsLog } from "@/lib/types";

type Props = { inn: InningsLog; order: string[]; nameOf: (id: string) => string; nextBowler: string | null };

/** Who is batting and bowling, and the over so far. */
export function Crease({ inn, order, nameOf, nextBowler }: Props) {
  const c = scorecard(inn.balls, order);
  const last = inn.balls.at(-1);
  const onStrike = last ? last.next?.[0] : order[0];
  const atCrease = c.batting.filter((b) => b.atCrease && !b.wicket);
  const over = last ? inn.balls.filter((b) => b.over === last.over) : [];
  const bowlerId = last?.bowler ?? nextBowler;
  const bowler = c.bowling.find((b) => b.id === bowlerId);
  // The stand since the last wicket.
  const since = inn.balls.slice(inn.balls.findLastIndex((b) => b.wicket !== null) + 1);
  const stand = { runs: since.reduce((n, b) => n + b.runs, 0), balls: since.filter((b) => b.ball !== "wd" && !b.ball.startsWith("nb")).length };
  return (
    <div className="grid min-h-28 gap-x-6 gap-y-3 rounded-md bg-board p-4 sm:grid-cols-2">
      <dl className="flex flex-col gap-1">
        {atCrease.map((b) => (
          <div key={b.id} className="flex items-baseline justify-between gap-3">
            <dt className="truncate font-medium">
              {nameOf(b.id)}
              {b.id === onStrike && <><span aria-hidden className="text-muted"> *</span><span className="sr-only">, on strike</span></>}
            </dt>
            <dd className="shrink-0"><span className="font-display text-2xl font-semibold leading-none">{b.runs}</span> <span className="text-muted">({b.balls})</span></dd>
          </div>
        ))}
        {inn.balls.length > 0 && atCrease.length === 2 && <div className="flex justify-between gap-3 text-sm text-muted"><dt>Partnership</dt><dd>{stand.runs} ({stand.balls})</dd></div>}
      </dl>
      <div className="flex flex-col gap-2">
        {bowlerId && (
          <p className="flex items-baseline justify-between gap-3">
            <span className="truncate font-medium">{nameOf(bowlerId)}</span>
            <span className="shrink-0"><span className="font-display text-2xl font-semibold leading-none">{bowler ? figures(bowler) : "0/0"}</span> <span className="text-muted">({bowler ? bowlOvers(bowler) : "0"})</span></span>
          </p>
        )}
        <BallStrip balls={over.map((b) => b.ball)} />
      </div>
    </div>
  );
}
