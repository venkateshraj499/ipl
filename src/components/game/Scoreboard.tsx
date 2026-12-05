import { formatOvers, type InningsScore } from "@/lib/types";
import { Crown } from "./Crown";

/** Number on manual-scoreboard plates; a plate flips when its digit changes. */
function Plates({ text }: { text: string }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {[...text].map((ch, i) =>
        ch === "/" ? (
          <span key={i} className="px-0.5 text-muted">/</span>
        ) : (
          <span key={i} className="min-w-[0.62em] overflow-hidden rounded-sm bg-ground text-center">
            <span key={ch} className="digit-flip block">{ch}</span>
          </span>
        ),
      )}
    </span>
  );
}

export type Side = {
  name: string;
  role: "champion" | "challenger";
  score: InningsScore | null;
  batting: boolean;
  /** Replaces "Champion" or "Challenger", for example in practice. */
  label?: string;
  crown?: boolean;
};

function Row({ side }: { side: Side }) {
  const { name, role, score, batting, label, crown = true } = side;
  const champ = role === "champion";
  const allOut = score?.wickets === 10;
  return (
    <div className={`flex items-center justify-between gap-3 border-l-4 px-4 py-3 ${champ ? "border-crown" : "border-ball"}`}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-display text-2xl font-semibold">
          {champ && crown && <Crown className="size-5 shrink-0 text-crown" />}
          <span className="truncate">{name}</span>
        </p>
        <p className="text-sm text-muted">
          {label ?? (champ ? "Champion" : "Challenger")}
          {batting && <span className="text-chalk">, batting</span>}
        </p>
      </div>
      {score ? (
        <div className="shrink-0 text-right">
          <span className="sr-only">{`${score.runs} ${allOut ? "all out" : `for ${score.wickets}`} in ${formatOvers(score.balls)} ${score.balls === 6 ? "over" : "overs"}`}</span>
          <span className="font-display text-5xl font-bold leading-none sm:text-6xl"><Plates text={allOut ? `${score.runs}` : `${score.runs}/${score.wickets}`} /></span>
          <span className="mt-1 block text-sm text-muted" aria-hidden>{allOut ? "all out, " : ""}{formatOvers(score.balls)} ov</span>
        </div>
      ) : (
        <p className="text-muted">Yet to bat</p>
      )}
    </div>
  );
}

/** `ground` is a line such as "At the Dust Bowl · Par 164". */
export function Scoreboard({ sides, status, ground }: { sides: [Side, Side]; status: string; ground?: string }) {
  return (
    <section aria-label="Score" className="overflow-hidden rounded-md bg-board">
      <Row side={sides[0]} />
      <div className="border-t border-rule"><Row side={sides[1]} /></div>
      <p className="border-t border-rule px-4 py-3 font-display text-xl font-medium">{status}</p>
      {ground && <p className="border-t border-rule px-4 py-2 text-sm text-muted">{ground}</p>}
    </section>
  );
}
