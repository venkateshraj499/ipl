import type { PlayerSummary } from "@/lib/types";

type Props = { players: PlayerSummary[]; side: "champion" | "challenger"; compact?: boolean };

export function XIList({ players, side, compact }: Props) {
  return (
    <ol className={`border-l-4 ${side === "champion" ? "border-crown" : "border-ball"}`}>
      {players.map((p, i) => (
        <li key={p.id} className={`flex items-baseline gap-3 border-b border-rule px-3 last:border-b-0 ${compact ? "py-1" : "py-2"}`}>
          <span className="w-6 text-right font-display text-lg text-muted">{i + 1}</span>
          <span className="flex-1 font-medium">{p.name}</span>
          {p.overseas && <span className="text-sm text-muted">overseas</span>}
          <span className="w-12 text-right text-sm text-muted">{p.role}</span>
        </li>
      ))}
    </ol>
  );
}
