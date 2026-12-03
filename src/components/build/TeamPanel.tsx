"use client";

import { Tabs } from "radix-ui";
import { ratingColour } from "@/components/game/Rating";
import { RULES, tally } from "@/lib/rules/team";
import { ratingsOf } from "@/lib/tiers";
import { formatPrice, type Opponent, type Player, type Role } from "@/lib/types";

type Props = { xi: Player[]; opponent: Opponent; onRemove: (p: Player) => void; onOpen: (p: Player) => void; onNeed: (role: Role) => void };

const tab = "min-h-11 flex-1 border-b-2 border-paper-rule font-semibold text-ink-muted data-[state=active]:border-ink data-[state=active]:text-ink lg:min-h-10";
const line = "flex items-center gap-2 border-b border-paper-rule pl-3 last:border-b-0";

function Row({ n, player: p, onOpen, children }: { n: number; player: Player; onOpen: (p: Player) => void; children?: React.ReactNode }) {
  const [main] = ratingsOf(p);
  return (
    <li className={line}>
      <span aria-hidden className="w-5 shrink-0 font-display text-lg text-ink-muted">{n}</span>
      <button type="button" onClick={() => onOpen(p)} className="min-h-11 min-w-0 flex-1 truncate text-left font-semibold underline decoration-transparent underline-offset-4 hover:decoration-current lg:min-h-8">
        {p.name}
      </button>
      {p.overseas && <span className="text-xs text-ink-muted"><span aria-hidden>OS</span><span className="sr-only">overseas</span></span>}
      <span className="w-9 text-right text-xs text-ink-muted">{p.role}</span>
      <span className={`w-6 text-right font-display text-lg font-semibold ${ratingColour(main!.value, true)}`}><span className="sr-only">{main!.label} rating </span>{main!.value}</span>
      <span className={`w-12 text-right font-display text-lg font-semibold ${ratingColour(main!.value, true)}`}>₹{p.priceCr.toFixed(1)}</span>
      {children}
    </li>
  );
}

/** The team sheet: your XI in batting order with every empty line showing, and the opponent's XI one tap away. */
export function TeamPanel({ xi, opponent, onRemove, onOpen, onNeed }: Props) {
  const order = [...xi].sort((a, b) => a.position - b.position);
  const t = tally(xi);
  // Places a rule speaks for come first. The rest can be anyone.
  const needs: (Role | null)[] = [
    ...Array<Role>(Math.max(0, RULES.keepers - t.keepers)).fill("WK"),
    ...Array<Role>(Math.max(0, RULES.bowlers - t.bowlers)).fill("BOWL"),
  ];
  const slots = Array.from({ length: Math.max(0, RULES.size - xi.length) }, (_, i) => needs[i] ?? null);
  return (
    <Tabs.Root defaultValue="mine">
      <Tabs.List aria-label="Teams" className="flex">
        <Tabs.Trigger value="mine" className={tab}>Your XI ({xi.length})</Tabs.Trigger>
        <Tabs.Trigger value="opponent" className={tab}>{opponent.id === "nets" ? "Nets XI" : `${opponent.name}’s XI`}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="mine">
        <ol>
          {order.map((p, i) => (
            <Row key={p.id} n={i + 1} player={p} onOpen={onOpen}>
              <button type="button" onClick={() => onRemove(p)} aria-label={`Remove ${p.name} from XI`} className="grid size-11 place-items-center text-xl text-ink-muted hover:text-ink lg:size-8">
                <span aria-hidden>×</span>
              </button>
            </Row>
          ))}
          {slots.map((role, i) => (
            <li key={i} className={`${line} h-11 lg:h-[2.0625rem]`}>
              <span aria-hidden className="w-5 shrink-0 font-display text-lg text-ink-muted">{xi.length + i + 1}</span>
              {role ? (
                <button type="button" onClick={() => onNeed(role)} className="min-h-11 flex-1 text-left font-medium underline decoration-ink-muted underline-offset-4 hover:decoration-ink lg:min-h-8">
                  {role === "WK" ? "Keeper needed" : "Bowler needed"}
                </button>
              ) : (
                <span className="text-sm text-ink-muted">Any player</span>
              )}
            </li>
          ))}
        </ol>
      </Tabs.Content>
      <Tabs.Content value="opponent">
        <ol>
          {opponent.xi.map((p, i) => <Row key={p.id} n={i + 1} player={p} onOpen={onOpen}><span className="w-2" /></Row>)}
        </ol>
        <p className="border-t border-paper-rule px-3 py-2 text-sm text-ink-muted">{formatPrice(opponent.xi.reduce((s, p) => s + p.priceCr, 0))} spent. You can’t pick these players.</p>
      </Tabs.Content>
    </Tabs.Root>
  );
}
