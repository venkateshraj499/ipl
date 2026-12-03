import { RULES, tally } from "@/lib/rules/team";
import { formatPrice, type Player } from "@/lib/types";

type Check = { label: string; value: string; state: "met" | "pending" | "broken" };

/** Top of the team sheet: money left and where it went, how many are picked, and the rules still to meet. */
export function TeamStatus({ xi }: { xi: Player[] }) {
  const t = tally(xi);
  const full = t.count === RULES.size;
  const over = t.left < 0;
  const checks: Check[] = [
    { label: "Keeper", value: `${t.keepers}/${RULES.keepers}`, state: t.keepers >= RULES.keepers ? "met" : "pending" },
    { label: "Bowlers", value: `${t.bowlers}/${RULES.bowlers}`, state: t.bowlers >= RULES.bowlers ? "met" : "pending" },
    { label: "Overseas", value: `${t.overseas}/${RULES.overseas}`, state: t.overseas > RULES.overseas ? "broken" : "pending" },
  ];
  const scale = Math.max(t.spent, RULES.budget);
  return (
    <div className="px-3 py-2.5">
      <dl className="grid grid-cols-6 gap-y-2">
        <div className="col-span-4 flex items-baseline gap-1.5">
          <dt className="order-2 text-sm text-ink-muted">left</dt>
          <dd className={`font-display text-4xl font-bold leading-none ${over ? "text-ball-fill" : ""}`}>
            {over && "−"}₹{Math.abs(t.left).toFixed(1)}<span className="text-2xl">cr</span>
          </dd>
        </div>
        <div className="col-span-2 flex items-baseline justify-end gap-1.5">
          <dt className="order-2 text-sm text-ink-muted">picked</dt>
          <dd className={`font-display text-4xl font-bold leading-none ${full ? "text-star-ink" : t.count > RULES.size ? "text-ball-fill" : ""}`}>{t.count}/{RULES.size}</dd>
        </div>
        {/* One block per player, as wide as their price. */}
        <div aria-hidden className="col-span-6 flex h-3 gap-0.5 overflow-hidden rounded-sm bg-paper-rule">
          {[...xi].sort((a, b) => a.position - b.position).map((p) => (
            <span key={p.id} title={`${p.name}, ${formatPrice(p.priceCr)}`} className={`h-full transition-[width] motion-reduce:transition-none ${over ? "bg-ball-fill" : "bg-ink"}`} style={{ width: `calc(${(100 * p.priceCr) / scale}% - 2px)` }} />
          ))}
        </div>
        {checks.map((c, i) => (
          <div key={c.label} className={`col-span-2 flex items-baseline gap-1 text-sm ${["", "justify-center", "justify-end"][i]}`}>
            <dt className="text-ink-muted">{c.label}</dt>
            <dd className={`whitespace-nowrap font-semibold ${c.state === "met" ? "text-star-ink" : c.state === "broken" ? "text-ball-fill" : ""}`}>
              {c.value}
              {c.state !== "pending" && <span aria-hidden> {c.state === "met" ? "✓" : "!"}</span>}
              <span className="sr-only">{c.state === "met" ? ", met" : c.state === "broken" ? ", rule broken" : c.label === "Overseas" ? " at most" : ", not met yet"}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** In one sentence: is the XI done, and if not, what's missing. */
export function TeamMessage({ xi, issues }: { xi: Player[]; issues: string[] }) {
  const t = tally(xi);
  const more = RULES.size - t.count;
  if (more <= 0) {
    return issues.length === 0 ? (
      <p aria-live="polite" className="font-semibold text-boundary"><span aria-hidden>✓ </span>All 11 picked. Your XI is ready.</p>
    ) : (
      <p aria-live="polite"><strong className="font-semibold text-ball-text">Not ready yet.</strong> {issues[0]}</p>
    );
  }
  const needs = [
    ...(t.keepers < RULES.keepers ? ["a keeper"] : []),
    ...(t.bowlers < RULES.bowlers ? [RULES.bowlers - t.bowlers === 1 ? "1 bowler" : `${RULES.bowlers - t.bowlers} bowlers`] : []),
  ];
  return (
    <p aria-live="polite" className="text-sm">
      <strong className="font-semibold">Pick {more} more{needs.length > 0 && `, including ${needs.join(" and ")}`}.</strong>{" "}
      {t.left > 0 && <span className="text-muted">About {formatPrice(Math.floor((t.left / more) * 10) / 10)} each.</span>}
    </p>
  );
}
