type Rule = { label: string; value: string; state: "met" | "pending" | "broken" };

export function RuleMeter({ rules }: { rules: Rule[] }) {
  return (
    <dl className="grid grid-cols-5 divide-x divide-rule rounded-md bg-board">
      {rules.map((r) => (
        <div key={r.label} className="flex flex-col px-0.5 py-2 text-center">
          <dt className="text-xs text-muted">{r.label}</dt>
          <dd className={`whitespace-nowrap font-display text-xl font-semibold ${r.state === "met" ? "text-boundary" : r.state === "broken" ? "text-ball-text" : ""}`}>
            {r.value}
            {r.state !== "pending" && <span aria-hidden className="ml-0.5 text-sm">{r.state === "met" ? "✓" : "!"}</span>}
            <span className="sr-only">{r.state === "met" ? ", met" : r.state === "broken" ? ", rule broken" : ", not met yet"}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
