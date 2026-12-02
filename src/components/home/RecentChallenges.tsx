import { Crown } from "@/components/game/Crown";
import { byMargin } from "@/lib/match/view";
import { formatAgo, type Challenge } from "@/lib/types";

export function RecentChallenges({ items, now }: { items: Challenge[]; now: number }) {
  return (
    <section aria-labelledby="recent">
      <h2 id="recent" className="mb-4 text-3xl">Latest challenges</h2>
      {items.length === 0 ? (
        <p className="text-muted">No one has challenged yet. You could be first.</p>
      ) : (
        <ul className="divide-y divide-rule border-y border-rule">
          {items.map((c) => {
            const won = c.outcome === "dethroned";
            return (
              <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[1fr_auto_6rem]">
                <p className="flex items-center gap-2 font-medium">
                  {won && <Crown className="size-4 shrink-0 text-crown" />}
                  <span>{won ? `${c.challenger} beat ${c.champion} ${byMargin(c.margin)} and took the crown` : `${c.challenger} lost to ${c.champion} ${byMargin(c.margin)}`}</span>
                </p>
                <p className="text-right font-display text-2xl font-semibold">
                  <span className="sr-only">Challenger </span>{c.challengerScore}
                  <span className="px-2 text-base font-medium text-muted">v</span>
                  <span className="sr-only">Champion </span><span className="text-crown">{c.championScore}</span>
                </p>
                <p className="col-span-2 text-sm text-muted sm:col-span-1 sm:text-right">{formatAgo(c.at, now)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
