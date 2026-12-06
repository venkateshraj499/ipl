import { Crown } from "@/components/game/Crown";
import { GroundFacts, PitchIcon } from "@/components/game/Ground";
import { groundOf } from "@/lib/match/grounds";
import { XIList } from "@/components/game/XIList";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { formatPrice, type Champion } from "@/lib/types";

/** The champion's team on a ground scoreboard, standing on its posts. */
export function ChampionBoard({ champion: c }: { champion: Champion }) {
  const spent = c.xi.reduce((sum, p) => sum + p.priceCr, 0);
  const overseas = c.xi.filter((p) => p.overseas).length;
  const summary = `${formatPrice(spent)} spent, ${overseas} overseas`;

  return (
    <section aria-label="Champion’s team">
      <div className="rounded-md border-4 border-board-raised bg-board">
        <div className="flex items-center justify-between gap-4 border-b border-rule p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-medium text-crown"><Crown className="size-5 text-crown" />Champion</p>
            <h2 className="mt-1 text-3xl">{c.teamName}</h2>
          </div>
          <p className="flex shrink-0 flex-col items-center">
            <span className="min-w-16 rounded-sm bg-ground px-3 text-center font-display text-6xl font-bold leading-[1.1] text-crown">{c.defences}</span>
            <span className="mt-1 text-sm text-muted">title {c.defences === 1 ? "defence" : "defences"}</span>
          </p>
        </div>
        {c.ground && (
          <div className="flex flex-col gap-1 border-b border-rule px-4 py-3">
            <p className="flex items-center gap-2 font-medium">
              <PitchIcon className="size-4 text-muted" />
              {c.setupStage === "ground" ? "Picking a ground" : `Defends at the ${groundOf(c.ground).name}`}
            </p>
            {c.setupStage !== "ground" && <GroundFacts id={c.ground} />}
          </div>
        )}
        <div className="hidden lg:block">
          <XIList players={c.xi} side="champion" compact />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-2 lg:border-t lg:border-rule lg:py-3">
          <p className="text-sm text-muted">{summary}</p>
          <div className="lg:hidden">
            <Sheet trigger={<Button variant="quiet">See the XI</Button>} title={c.teamName} description={summary}>
              <XIList players={c.xi} side="champion" />
            </Sheet>
          </div>
        </div>
      </div>
      <div aria-hidden className="hidden justify-between border-b-2 border-board-raised px-16 lg:flex">
        <span className="h-8 w-3 bg-board-raised" />
        <span className="h-8 w-3 bg-board-raised" />
      </div>
    </section>
  );
}
