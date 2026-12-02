import type { Filters } from "./filters";

type Props = { value: Filters; onChange: (f: Filters) => void; idPrefix: string };

const selects = [
  { key: "origin", label: "Players from", options: [["all", "Anywhere"], ["india", "India"], ["overseas", "Overseas"]] },
  { key: "price", label: "Price", options: [["any", "Any price"], ["low", "Under ₹5cr"], ["mid", "₹5cr to ₹9.5cr"], ["high", "₹10cr and up"]] },
  { key: "bowling", label: "Bowling", options: [["any", "Any type"], ["pace", "Pace"], ["spin", "Spin"]] },
  { key: "phase", label: "Strong in", options: [["any", "Any phase"], ["0", "Powerplay"], ["1", "Middle overs"], ["2", "Death overs"]] },
] as const;

export const selectClass = "min-h-11 w-full rounded-md border border-control bg-ground px-3";

export function FilterFields({ value, onChange, idPrefix }: Props) {
  return (
    <div className="flex flex-col gap-4">
      {selects.map((s) => (
        <div key={s.key} className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-${s.key}`} className="text-sm text-muted">{s.label}</label>
          <select id={`${idPrefix}-${s.key}`} value={value[s.key]} onChange={(e) => onChange({ ...value, [s.key]: e.target.value } as Filters)} className={selectClass}>
            {s.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
      ))}
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={value.available} onChange={(e) => onChange({ ...value, available: e.target.checked })} className="size-5 accent-chalk" />
        Only players I can add
      </label>
    </div>
  );
}
