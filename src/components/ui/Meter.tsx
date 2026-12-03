type Props = { label: string; value: number; max?: number; fill?: string };

export function Meter({ label, value, max = 100, fill = "bg-chalk" }: Props) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3"
    >
      <span className="text-muted">{label}</span>
      <span className="h-2 overflow-hidden rounded-sm bg-board-raised">
        <span className={`block h-full ${fill}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}
