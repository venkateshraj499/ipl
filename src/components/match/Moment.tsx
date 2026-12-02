import { howOut, scorecard } from "@/lib/match/summary";
import type { InningsLog } from "@/lib/types";

type Props = { inn: InningsLog | undefined; order: string[]; nameOf: (id: string) => string; opening: string };

/** The last ball. Boundaries, wickets and milestones take over the panel; other balls tick quietly. */
export function Moment({ inn, order, nameOf, opening }: Props) {
  const b = inn?.balls.at(-1);
  if (!inn || !b) return <div className="flex min-h-32 items-center rounded-md bg-board px-4"><p className="text-lg text-muted">{opening}</p></div>;
  let tone = "bg-board";
  let big: string | null = null;
  let detail = b.text;
  if (b.wicket) {
    const line = scorecard(inn.balls, order).batting.find((x) => x.id === b.wicket!.out)!;
    tone = "bg-ball-fill";
    big = "Wicket";
    detail = `${nameOf(line.id)} ${howOut(line.wicket, nameOf)}, ${line.runs} (${line.balls})`;
  } else if (b.batRuns === 6) {
    tone = "bg-boundary text-ground";
    big = "Six";
  } else if (b.batRuns === 4) {
    tone = "border-2 border-boundary bg-board";
    big = "Four";
  }
  return (
    <div key={inn.balls.length} className={`flex min-h-32 flex-col justify-center rounded-md px-4 py-3 ${tone} ${big || b.milestone ? "moment-in" : ""}`}>
      {big && <p className="font-display text-6xl font-bold leading-none">{big}</p>}
      <p className={big ? "pt-1 text-lg" : "text-xl"}>
        {!big && <span className="pr-3 text-muted">{b.over}.{b.legal}</span>}
        {detail}
      </p>
      {b.milestone && <p className="font-display text-2xl font-semibold">{b.milestone}</p>}
    </div>
  );
}
