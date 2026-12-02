export function Attempts({ left, max = 5 }: { left: number; max?: number }) {
  return (
    <span className="inline-flex items-center gap-2" role="img" aria-label={`${left} of ${max} attempts left`}>
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`size-3 rounded-full ${i < left ? "bg-ball" : "border border-control"}`} />
        ))}
      </span>
      <span className="font-display text-xl font-semibold" aria-hidden>
        {left}/{max}
      </span>
    </span>
  );
}
