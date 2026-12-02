"use client";

import { Tabs } from "radix-ui";
import { XIList } from "@/components/game/XIList";
import { RULES } from "@/lib/rules/team";
import { formatPrice, type Opponent, type Player } from "@/lib/types";

type Props = { xi: Player[]; opponent: Opponent; onRemove: (p: Player) => void; onOpen: (p: Player) => void };

const tab = "min-h-11 flex-1 border-b-2 border-transparent font-semibold text-muted data-[state=active]:border-chalk data-[state=active]:text-chalk";

/** Your XI in natural batting order, with the opponent's XI one tap away. */
export function TeamPanel({ xi, opponent, onRemove, onOpen }: Props) {
  const order = [...xi].sort((a, b) => a.position - b.position);
  return (
    <Tabs.Root defaultValue="mine">
      <Tabs.List aria-label="Teams" className="flex border-b border-rule">
        <Tabs.Trigger value="mine" className={tab}>Your XI ({xi.length})</Tabs.Trigger>
        <Tabs.Trigger value="opponent" className={tab}>{opponent.id === "nets" ? "Nets XI" : `${opponent.name}’s XI`}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="mine">
        <ol className="border-l-4 border-ball">
          {order.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 border-b border-rule pl-3">
              <span className="w-5 text-right font-display text-lg text-muted">{i + 1}</span>
              <button type="button" onClick={() => onOpen(p)} className="min-h-11 min-w-0 flex-1 lg:min-h-9 truncate text-left font-medium underline decoration-transparent underline-offset-4 hover:decoration-control">
                {p.name}
              </button>
              {p.overseas && <span className="text-xs text-muted"><span aria-hidden>OS</span><span className="sr-only">overseas</span></span>}
              <span className="w-11 text-right text-xs text-muted">{p.role}</span>
              <span className="w-10 text-right font-display text-lg font-semibold">{p.priceCr.toFixed(1)}</span>
              <button type="button" onClick={() => onRemove(p)} aria-label={`Remove ${p.name} from XI`} className="grid size-11 place-items-center lg:size-9 text-xl text-muted hover:text-chalk">
                <span aria-hidden>×</span>
              </button>
            </li>
          ))}
          {Array.from({ length: Math.max(0, RULES.size - xi.length) }, (_, i) => (
            <li key={i} className="flex h-9 items-center gap-2 border-b border-rule pl-3 text-muted last:border-b-0">
              <span className="w-5 text-right font-display text-lg">{xi.length + i + 1}</span>
              <span className="text-sm">Empty</span>
            </li>
          ))}
        </ol>
      </Tabs.Content>
      <Tabs.Content value="opponent">
        <XIList players={opponent.xi} side="champion" compact />
        <p className="px-3 py-2 text-sm text-muted">{formatPrice(opponent.xi.reduce((s, p) => s + p.priceCr, 0))} spent. You can’t pick these players.</p>
      </Tabs.Content>
    </Tabs.Root>
  );
}
