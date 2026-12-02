export function Crown({ className = "size-5 text-crown" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 20" className={`${className}`} fill="currentColor" aria-hidden>
      <path d="M1 3l6 5 5-8 5 8 6-5-2.5 12h-17zM3.5 17h17v3h-17z" />
    </svg>
  );
}

export function CrownBadge({ defences }: { defences: number }) {
  return (
    <div className="flex items-end gap-3">
      <span className="font-display text-7xl font-bold leading-[0.8] text-crown">{defences}</span>
      <span className="font-display text-xl font-medium leading-tight">
        title
        <br />
        {defences === 1 ? "defence" : "defences"}
      </span>
    </div>
  );
}
